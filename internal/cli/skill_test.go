package cli

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTheSkillIsInstalledLinkedAndRemoved(t *testing.T) {
	term := newTerminal(t)
	places := skillPlaces{home: term.Home}
	if err := os.Mkdir(filepath.Join(term.Home, ".claude"), 0o755); err != nil {
		t.Fatal(err)
	}
	for range 2 { // again changes nothing
		if status, out, err := term.run("skill", "setup"); status != 0 || !strings.Contains(out, "Skipped Gemini") {
			t.Fatalf("%d %s %s", status, out, err)
		}
	}
	through, err := os.ReadFile(filepath.Join(places.link(".claude"), "SKILL.md"))
	if err != nil || string(through) != skillStub {
		t.Fatalf("%v", err)
	}
	if _, err := os.Lstat(filepath.Join(term.Home, ".gemini")); err == nil {
		t.Error("made a folder for an agent that is not used here")
	}
	if status, out, _ := term.run("skill", "status"); status != 0 || strings.Count(out, "(installed)") != 2 {
		t.Fatalf("%d %s", status, out)
	}
	if status, _, err := term.run("skill", "remove"); status != 0 {
		t.Fatalf("%d %s", status, err)
	}
	for _, path := range []string{places.folder(), places.link(".claude")} {
		if _, err := os.Lstat(path); !os.IsNotExist(err) {
			t.Errorf("%s is still there", path)
		}
	}
}

func TestSomebodyElsesSkillIsNeitherWrittenNorRemoved(t *testing.T) {
	term := newTerminal(t)
	places := skillPlaces{home: term.Home}
	mine := []string{term.write(t, places.file()), term.write(t, filepath.Join(places.link(".claude"), "SKILL.md"))}
	for _, sub := range []string{"setup", "remove"} {
		if status, _, err := term.run("skill", sub); status != 1 || !strings.Contains(err, "left as it is") {
			t.Fatalf("%s: %d %s", sub, status, err)
		}
		for _, path := range mine {
			if kept, _ := os.ReadFile(path); string(kept) != "x\n" {
				t.Errorf("%s changed %s", sub, path)
			}
		}
	}
}

func TestAFileKeptBesideTheStubIsLeft(t *testing.T) {
	term := newTerminal(t)
	places := skillPlaces{home: term.Home}
	term.run("skill", "setup")
	notes := term.write(t, filepath.Join(places.folder(), "my-notes.md"))
	if status, _, err := term.run("skill", "remove"); status != 0 {
		t.Fatalf("%d %s", status, err)
	}
	if _, err := os.Stat(notes); err != nil {
		t.Fatal("a file that is not ours was removed")
	}
}

// Some people link ~/.claude/skills to ~/.agents/skills, or the other way.
func TestAnAgentWhoseSkillsAreTheSameFolder(t *testing.T) {
	term := newTerminal(t)
	places := skillPlaces{home: term.Home}
	for _, folder := range []string{".claude", ".agents/skills"} {
		if err := os.MkdirAll(filepath.Join(term.Home, folder), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink(filepath.Join(term.Home, ".agents/skills"), filepath.Join(term.Home, ".claude/skills")); err != nil {
		t.Fatal(err)
	}
	if status, _, err := term.run("skill", "setup"); status != 0 {
		t.Fatalf("%d %s", status, err)
	}
	if info, err := os.Lstat(places.folder()); err != nil || !info.IsDir() {
		t.Fatal("the stub's folder is not a folder")
	}
	if status, _, err := term.run("skill", "remove"); status != 0 {
		t.Fatalf("%d %s", status, err)
	}
	if _, err := os.Lstat(places.folder()); !os.IsNotExist(err) {
		t.Fatal("still there")
	}
}

func TestTheGuideAndTheStubNameTheCommands(t *testing.T) {
	term := newTerminal(t)
	_, guide, _ := term.run("skill", "show")
	for _, each := range []string{"selection --json", "current --json", "--wait", "unsaved", `{"running": true, "selected": false}`, "edited", "failed", "missing",
		"problem", "changed-on-disk", "read-only", "open-elsewhere", "folder-unavailable", "file-gone", "other"} {
		if !strings.Contains(guide, each) {
			t.Errorf("the guide does not say %q", each)
		}
	}
	if !strings.HasPrefix(skillStub, "---\nname: mdwn\n") || !strings.Contains(skillStub, "mdwn skill show") {
		t.Error("the stub does not lead to the guide")
	}
}
