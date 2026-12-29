package terminal

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// Pane is one open terminal. Title is what is in it, Place where it is.
type Pane struct {
	ID      string `json:"id"`
	Program string `json:"program"`
	Title   string `json:"title"`
	Place   string `json:"place"`
}

// Panes reaches the panes of rex and tmux through their own commands, run with
// arguments and never through a shell. A program that is not there is "".
type Panes struct {
	rex, tmux string
	limit     time.Duration
}

// Find looks for both programs each time it is asked, so one installed since
// the app opened is found.
func Find() *Panes {
	home, _ := os.UserHomeDir()
	path := os.Getenv("PATH")
	shared := []string{"/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin", filepath.Join(home, ".local/bin")}
	among := func(name string) []string {
		var found []string
		for _, dir := range shared {
			found = append(found, filepath.Join(dir, name))
		}
		return found
	}
	inApp := filepath.Join(home, "Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex")
	return &Panes{
		rex:   find("rex", path, append([]string{inApp}, among("rex")...)),
		tmux:  find("tmux", path, among("tmux")),
		limit: 3 * time.Second,
	}
}

// find looks along PATH and then in places: an app opened from Finder is given
// only the system's own folders.
func find(name, path string, places []string) string {
	for _, dir := range filepath.SplitList(path) {
		if filepath.IsAbs(dir) && canRun(filepath.Join(dir, name)) {
			return filepath.Join(dir, name)
		}
	}
	for _, place := range places {
		if canRun(place) {
			return place
		}
	}
	return ""
}

func canRun(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.Mode().IsRegular() && info.Mode().Perm()&0o111 != 0
}

// List returns the panes open now. One that is not running, does not answer or
// answers something else has none, and does not hide the other's.
func (p *Panes) List() []Pane {
	ctx, cancel := context.WithTimeout(context.Background(), p.limit)
	defer cancel()
	return append(p.rexPanes(ctx), p.tmuxPanes(ctx)...)
}

func (p *Panes) rexPanes(ctx context.Context) []Pane {
	panes := []Pane{}
	var sessions struct {
		Sessions []struct {
			ID    string `json:"session_id"`
			Label string `json:"label"`
		} `json:"sessions"`
	}
	// Asked of a server that is running; without this, asking starts one.
	if !p.rexJSON(ctx, &sessions, "ls", "--autostart=false", "--json") {
		return panes
	}
	for _, session := range sessions.Sessions {
		var listed struct {
			Blocks []struct {
				ID        string `json:"block_id"`
				Label     string `json:"label"`
				Flavor    string `json:"flavor"`
				Placement string `json:"placement"`
			} `json:"blocks"`
		}
		if !p.rexJSON(ctx, &listed, "block", "ls", "--autostart=false", "--json", "-s", session.ID) {
			continue
		}
		for _, block := range listed.Blocks {
			if !strings.Contains(block.Flavor, "terminal") || block.Placement == "hidden" || !rexID.MatchString(block.ID) {
				continue
			}
			panes = append(panes, Pane{
				ID: block.ID, Program: "rex", Title: orShell(block.Label),
				// Panes share labels; the end of the ID is how rex tells them apart.
				Place: strings.TrimPrefix(session.Label+" · "+block.ID[len(block.ID)-6:], " · "),
			})
		}
	}
	return panes
}

func (p *Panes) rexJSON(ctx context.Context, into any, arguments ...string) bool {
	output, err := run(ctx, p.rex, arguments...)
	return err == nil && json.Unmarshal([]byte(output), into) == nil
}

func (p *Panes) tmuxPanes(ctx context.Context) []Pane {
	panes := []Pane{}
	// A session's name cannot hold a ":". Without -u, and with no locale in the
	// environment, tmux answers "_" for every byte of Hangul.
	output, err := run(ctx, p.tmux, "-u", "list-panes", "-a", "-F",
		"#{pane_id}:#{session_name}:#{window_index}.#{pane_index}:#{pane_current_command}:"+
			"#{?#{||:#{==:#{pane_title},#{host}},#{==:#{pane_title},#{host_short}}},,#{pane_title}}")
	if err != nil {
		return panes
	}
	for line := range strings.Lines(output) {
		parts := strings.SplitN(strings.TrimSpace(line), ":", 5)
		if len(parts) == 5 && tmuxID.MatchString(parts[0]) {
			panes = append(panes, Pane{ID: parts[0], Program: "tmux", Title: tmuxTitle(parts[3], parts[4]), Place: parts[1] + ":" + parts[2]})
		}
	}
	return panes
}

// tmuxTitle is what the program calls the pane, and the program's own name where
// that is one: Claude Code runs under its version number.
func tmuxTitle(program, title string) string {
	switch {
	case strings.TrimSpace(title) == "":
		return orShell(program)
	case versionNumber.MatchString(program):
		return title
	}
	return title + " (" + orShell(program) + ")"
}

func orShell(title string) string {
	if title = strings.TrimSpace(title); title != "" {
		return title
	}
	return "shell"
}

var (
	rexID  = regexp.MustCompile(`^block:[0-9A-Za-z-]{6,}$`)
	tmuxID = regexp.MustCompile(`^%[0-9]+$`)

	versionNumber = regexp.MustCompile(`^[0-9]+(\.[0-9]+)+$`)
)

// Type puts text on the pane's input line, with a space after it, and leaves it
// there for the reader to send.
//
// The space closes the list of files an agent opens at "@", which would
// otherwise take the Enter that comes next. It also keeps a ";" at the end of a
// name from being the end of a tmux command.
func (p *Panes) Type(program, pane, text string) error {
	if text == "" {
		return errors.New("there is nothing to send")
	}
	if err := typeable(text); err != nil {
		return err
	}
	text += " "
	ctx, cancel := context.WithTimeout(context.Background(), p.limit)
	defer cancel()
	var err error
	switch {
	case program == "rex" && rexID.MatchString(pane):
		_, err = run(ctx, p.rex, "send", "--autostart=false", "-b", pane, "--", text)
	case program == "tmux" && tmuxID.MatchString(pane):
		if err := p.tmuxShows(ctx, pane); err != nil {
			return err
		}
		_, err = run(ctx, p.tmux, "-u", "send-keys", "-l", "-t", pane, "--", text)
	default:
		return errors.New("that is not a terminal pane")
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return fmt.Errorf("%s did not answer, and the reference may have arrived; look at the pane before sending it again", program)
	}
	return err
}

// tmuxShows asks first, because tmux reports success for a pane that is gone and
// for one scrolled back, where what is typed is taken as commands and lost.
func (p *Panes) tmuxShows(ctx context.Context, pane string) error {
	state, err := run(ctx, p.tmux, "-u", "display-message", "-p", "-t", pane, "#{pane_in_mode}#{pane_dead}")
	if err != nil {
		return err
	}
	switch strings.TrimSpace(state) {
	case "00":
		return nil
	case "", "01":
		return errors.New("that tmux pane is no longer open")
	}
	return errors.New("that tmux pane is scrolled back; press q in it, then send again")
}
