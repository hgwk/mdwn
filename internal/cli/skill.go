package cli

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// agents are those that read skills from a folder of their own rather than
// from ~/.agents, by the folder each keeps in the home folder.
var agents = []struct{ folder, name string }{
	{".claude", "Claude Code"},
	{".gemini", "Gemini / Antigravity"},
}

// What is found where a skill goes.
type placeState string

const (
	installed placeState = "installed"
	missing   placeState = "missing"
	notOurs   placeState = "not ours"
	notUsed   placeState = "not used here"
	movedApp  placeState = "leads to an app that is gone"
	outdated  placeState = "installed, from another version"
)

// Place is a file or link MDWN can put outside the user's documents, and what
// is there now.
type Place struct {
	Name  string     `json:"name"`
	Path  string     `json:"path"`
	State placeState `json:"state"`
}

// skillPlaces are where the skill lives under one home folder: a stub in one
// place, and a link to it for each agent that looks elsewhere.
type skillPlaces struct{ home string }

func (p skillPlaces) folder() string { return filepath.Join(p.home, ".agents", "skills", "mdwn") }
func (p skillPlaces) file() string   { return filepath.Join(p.folder(), "SKILL.md") }
func (p skillPlaces) link(agent string) string {
	return filepath.Join(p.home, agent, "skills", "mdwn")
}

// stub looks at the stub without following a link: a skill kept elsewhere and
// linked here is the user's arrangement.
func (p skillPlaces) stub() placeState {
	folder, err := os.Lstat(p.folder())
	if errors.Is(err, os.ErrNotExist) {
		return missing
	}
	if err != nil || !folder.IsDir() {
		return notOurs
	}
	file, err := os.Lstat(p.file())
	if errors.Is(err, os.ErrNotExist) {
		if inside, err := os.ReadDir(p.folder()); err != nil || len(inside) > 0 {
			return notOurs
		}
		return missing
	}
	if err != nil || !file.Mode().IsRegular() {
		return notOurs
	}
	content, err := os.ReadFile(p.file())
	if err != nil || !strings.Contains(string(content), stubMark) {
		return notOurs
	}
	return installed
}

func (p skillPlaces) linked(agent string) placeState {
	link := p.link(agent)
	if _, err := os.Lstat(link); errors.Is(err, os.ErrNotExist) {
		return missing
	} else if err != nil {
		return notOurs
	}
	if p.isOurLink(link) {
		return installed
	}
	// The agent's skills folder can itself be a link to ~/.agents/skills, which
	// makes the stub be there already.
	there, thereErr := os.Stat(link)
	stub, stubErr := os.Stat(p.folder())
	if thereErr == nil && stubErr == nil && os.SameFile(there, stub) {
		return installed
	}
	return notOurs
}

func (p skillPlaces) isOurLink(link string) bool {
	to, err := os.Readlink(link)
	if err != nil {
		return false
	}
	if !filepath.IsAbs(to) {
		to = filepath.Join(filepath.Dir(link), to)
	}
	return filepath.Clean(to) == p.folder()
}

func (p skillPlaces) hasAgent(agent string) bool {
	info, err := os.Stat(filepath.Join(p.home, agent))
	return err == nil && info.IsDir()
}

func (env Environment) skill(sub string) error {
	if sub == "show" {
		fmt.Fprint(env.Stdout, skillGuide)
		return nil
	}
	if env.Home == "" {
		return errors.New("the home folder is not known")
	}
	places := skillPlaces{home: env.Home}
	switch sub {
	case "setup":
		return env.setUpSkill(places)
	case "remove":
		return env.removeSkill(places)
	}
	for _, place := range places.status() {
		fmt.Fprintf(env.Stdout, "%s: %s (%s)\n", place.Name, place.Path, place.State)
	}
	return nil
}

// status is every place the skill goes, and what is there now.
func (p skillPlaces) status() []Place {
	stub := p.stub()
	if content, err := os.ReadFile(p.file()); stub == installed && err == nil && string(content) != skillStub {
		stub = outdated
	}
	found := []Place{{Name: "Skill", Path: p.file(), State: stub}}
	for _, agent := range agents {
		state := p.linked(agent.folder)
		if state == missing && !p.hasAgent(agent.folder) {
			state = notUsed
		}
		found = append(found, Place{Name: agent.name, Path: p.link(agent.folder), State: state})
	}
	return found
}

// writeStub puts the stub in place whole: made beside its folder and moved over
// the one there, so a full disk or a crash leaves that one as it was.
func (p skillPlaces) writeStub() error {
	folder, err := os.MkdirTemp(filepath.Dir(p.folder()), ".mdwn-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(folder)
	made := filepath.Join(folder, "SKILL.md")
	if err := os.WriteFile(made, []byte(skillStub), 0o644); err != nil {
		return err
	}
	return os.Rename(made, p.file())
}

func (env Environment) setUpSkill(places skillPlaces) error {
	if places.stub() == notOurs {
		return fmt.Errorf("%s was not written by mdwn, so it was left as it is", places.folder())
	}
	if err := os.MkdirAll(places.folder(), 0o755); err != nil {
		return err
	}
	if err := places.writeStub(); err != nil {
		return err
	}
	fmt.Fprintf(env.Stdout, "Installed %s\n", places.file())
	left := false
	for _, agent := range agents {
		link := places.link(agent.folder)
		switch state := places.linked(agent.folder); {
		case state == notOurs:
			fmt.Fprintf(env.Stderr, "mdwn: %s was not made by mdwn, so it was left as it is\n", link)
			left = true
		case state == installed:
			fmt.Fprintf(env.Stdout, "Linked %s\n", link)
		case !places.hasAgent(agent.folder):
			fmt.Fprintf(env.Stdout, "Skipped %s: not used here\n", agent.name)
		default:
			if err := os.MkdirAll(filepath.Dir(link), 0o755); err != nil {
				return err
			}
			if err := os.Symlink(places.folder(), link); err != nil {
				return err
			}
			fmt.Fprintf(env.Stdout, "Linked %s\n", link)
		}
	}
	if left {
		return errAlreadySaid
	}
	return nil
}

// removeSkill takes away the links and the stub, and the folder only when the
// stub was all it held.
func (env Environment) removeSkill(places skillPlaces) error {
	state := places.stub()
	left := state == notOurs
	for _, agent := range agents {
		link := places.link(agent.folder)
		if places.isOurLink(link) {
			if err := os.Remove(link); err != nil {
				return err
			}
			fmt.Fprintf(env.Stdout, "Removed %s\n", link)
		} else if places.linked(agent.folder) == notOurs {
			fmt.Fprintf(env.Stderr, "mdwn: %s was not made by mdwn, so it was left as it is\n", link)
			left = true
		}
	}
	switch state {
	case notOurs:
		fmt.Fprintf(env.Stderr, "mdwn: %s was not written by mdwn, so it was left as it is\n", places.folder())
	case installed:
		if err := os.Remove(places.file()); err != nil {
			return err
		}
		fmt.Fprintf(env.Stdout, "Removed %s\n", places.file())
		_ = os.Remove(places.folder()) // refused while it holds anything else
	}
	if left {
		return errAlreadySaid
	}
	return nil
}
