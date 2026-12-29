package main

import (
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	"MDWN/internal/control"
)

func TestTheFolderAlreadyOpenIsKnownByAnotherPath(t *testing.T) {
	folder := t.TempDir()
	link := filepath.Join(t.TempDir(), "link")
	if err := os.Symlink(folder, link); err != nil {
		t.Skip(err)
	}
	app := NewApp()
	if got := app.asOpenFolder(link); got != link {
		t.Fatalf("with no folder open: %s", got)
	}
	if _, err := app.workspace.Open(folder); err != nil {
		t.Fatal(err)
	}
	if got := app.asOpenFolder(link); got != folder {
		t.Fatalf("got %s, want %s", got, folder)
	}
	if other := t.TempDir(); app.asOpenFolder(other) != other {
		t.Fatal("another folder was taken for the open one")
	}
}

func TestStartingFromFinderIsNotACommand(t *testing.T) {
	if got := commandArguments([]string{"-psn_0_12345"}); len(got) != 0 {
		t.Fatalf("%q", got)
	}
	if got := commandArguments([]string{"--wait", "a.md"}); !slices.Equal(got, []string{"--wait", "a.md"}) {
		t.Fatalf("%q", got)
	}
	if version() == "" {
		t.Fatal("the version was not read from wails.json")
	}
}

func TestAWaitTellsWhatBecameOfTheFile(t *testing.T) {
	folder := t.TempDir()
	plan, renamed := filepath.Join(folder, "plan.md"), filepath.Join(folder, "renamed.md")
	write := func(path, text string) {
		t.Helper()
		if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	for name, each := range map[string]struct {
		meanwhile func()
		closedAt  string
		want      control.Outcome
	}{
		"left as it was": {func() {}, plan, control.Outcome{Path: plan, Changes: []control.LineChange{}}},
		"edited and renamed": {func() { write(renamed, "one\nTWO\n") }, renamed,
			control.Outcome{Path: renamed, Changed: true, Changes: []control.LineChange{{Line: 2, Lines: 1, Removed: 1}}}},
		"gone": {func() { _ = os.Remove(plan) }, plan,
			control.Outcome{Path: plan, Changed: true, Unreadable: true, Changes: []control.LineChange{}}},
	} {
		write(plan, "one\ntwo\n")
		var got []control.Answer
		reply := NewApp().tellingWhatChanged(func(answer control.Answer) { got = append(got, answer) })
		reply(control.Answer{Path: plan})
		each.meanwhile()
		reply(control.Answer{Path: each.closedAt, Closed: true})
		if len(got) != 2 || got[0].Outcome != nil || got[1].Outcome == nil || !reflect.DeepEqual(*got[1].Outcome, each.want) {
			t.Errorf("%s: %+v", name, got[1].Outcome)
		}
	}
}

func TestComparedFilesAreReadAgainAndNoOthers(t *testing.T) {
	folder := t.TempDir()
	left, right := filepath.Join(folder, "left.md"), filepath.Join(folder, "right.md")
	for _, path := range []string{left, right} {
		if err := os.WriteFile(path, []byte("was\n"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	app := NewApp()
	if texts := app.ComparedFiles(); texts == nil || len(texts) != 0 {
		t.Fatalf("before any diff: %v", texts)
	}
	if _, err := app.textsToCompare(left, right); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(left, []byte("is\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(right); err != nil {
		t.Fatal(err)
	}
	texts := app.ComparedFiles()
	slices.SortFunc(texts, func(a, b control.Text) int { return strings.Compare(a.Path, b.Path) })
	if !slices.Equal(texts, []control.Text{{Path: left, Content: "is\n"}, {Path: right, Gone: true}}) {
		t.Fatalf("%v", texts)
	}
}
