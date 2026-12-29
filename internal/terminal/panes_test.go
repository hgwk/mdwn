//go:build !windows

package terminal

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// fake stands in for rex or tmux: a script that writes down each argument it was
// given, one to a line, and answers as told. No test here reaches a real pane.
func fake(t *testing.T, name, answers string) (path string, asked func() string) {
	t.Helper()
	dir := t.TempDir()
	path, log := filepath.Join(dir, name), filepath.Join(dir, "asked")
	script := "#!/bin/sh\nprintf '%s\\n' \"$@\" --- >> '" + log + "'\n" + answers + "\n"
	if err := os.WriteFile(path, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	return path, func() string {
		data, _ := os.ReadFile(log)
		return string(data)
	}
}

const rexAnswers = `case "$1" in
ls) echo '{"sessions":[{"session_id":"session:1","label":"작업"}]}' ;;
block) echo '{"blocks":[
 {"block_id":"block:aaaaaa111111","label":"claude","flavor":"com.superlogical.terminal.shell","placement":"placed"},
 {"block_id":"block:bbbbbb222222","label":"hidden","flavor":"com.superlogical.terminal.shell","placement":"hidden"},
 {"block_id":"block:cccccc333333","label":"page","flavor":"com.superlogical.web","placement":"placed"}]}' ;;
esac`

const tmuxAnswers = `case "$*" in
*list-panes*) printf '%s\n' '%3:my 노트:0.1:claude:' ;;
*display-message*) echo 00 ;;
esac`

func TestTheOpenPanesOfBothAreListed(t *testing.T) {
	rex, _ := fake(t, "rex", rexAnswers)
	tmux, asked := fake(t, "tmux", tmuxAnswers)
	got := (&Panes{rex: rex, tmux: tmux, limit: 5 * time.Second}).List()
	want := []Pane{
		{ID: "block:aaaaaa111111", Program: "rex", Title: "claude", Place: "작업 · 111111"},
		{ID: "%3", Program: "tmux", Title: "claude", Place: "my 노트:0.1"},
	}
	if !slices.Equal(got, want) {
		t.Fatalf("panes = %+v\nwant    %+v", got, want)
	}
	// Without -u an app opened from Finder, which has no locale, gets "____".
	if !strings.HasPrefix(asked(), "-u\nlist-panes\n") {
		t.Fatalf("tmux was asked %q", asked())
	}
}

func TestOneThatFailsOrIsMissingDoesNotHideTheOther(t *testing.T) {
	tmux, _ := fake(t, "tmux", tmuxAnswers)
	broken, _ := fake(t, "rex", "echo not json")
	for _, rex := range []string{"", broken, filepath.Join(t.TempDir(), "gone")} {
		if got := (&Panes{rex: rex, tmux: tmux, limit: 5 * time.Second}).List(); len(got) != 1 {
			t.Fatalf("with rex at %q: %+v", rex, got)
		}
	}
	if got := (&Panes{limit: time.Second}).List(); got == nil || len(got) != 0 {
		t.Fatalf("with neither: %#v", got)
	}
}

func TestAReferenceIsTypedAndNothingPressesEnter(t *testing.T) {
	rex, rexAsked := fake(t, "rex", "")
	tmux, tmuxAsked := fake(t, "tmux", tmuxAnswers)
	panes := &Panes{rex: rex, tmux: tmux, limit: 5 * time.Second}
	text := `@"/w/회의 $(id); x.md#L2-3"`
	if err := panes.Type("rex", "block:aaaaaa111111", text); err != nil {
		t.Fatal(err)
	}
	if err := panes.Type("tmux", "%3", text); err != nil {
		t.Fatal(err)
	}
	// The space after it closes the agent's list of files, which would take the
	// Enter that follows, and keeps tmux from reading a last ";" as its own.
	if want := "send\n--autostart=false\n-b\nblock:aaaaaa111111\n--\n" + text + " \n---\n"; rexAsked() != want {
		t.Fatalf("rex was asked %q\nwant          %q", rexAsked(), want)
	}
	if want := "-u\nsend-keys\n-l\n-t\n%3\n--\n" + text + " \n---\n"; !strings.HasSuffix(tmuxAsked(), want) {
		t.Fatalf("tmux was asked %q\nwant at the end %q", tmuxAsked(), want)
	}
}

func TestTextATerminalWouldActOnNeverReachesAPane(t *testing.T) {
	rex, rexAsked := fake(t, "rex", "")
	tmux, tmuxAsked := fake(t, "tmux", tmuxAnswers)
	panes := &Panes{rex: rex, tmux: tmux, limit: 5 * time.Second}
	for _, text := range []string{"", "a\n", "a\rb", "\x1b[A", "a\x03", "a\u0085", "a\u2028b", "a\xff"} {
		if panes.Type("rex", "block:aaaaaa111111", text) == nil || panes.Type("tmux", "%3", text) == nil {
			t.Errorf("%q was typed", text)
		}
	}
	if asked := rexAsked() + tmuxAsked(); asked != "" {
		t.Fatalf("something was run: %q", asked)
	}
}

func TestAPaneIsNamedOnlyByAnID(t *testing.T) {
	rex, rexAsked := fake(t, "rex", "")
	tmux, tmuxAsked := fake(t, "tmux", tmuxAnswers)
	panes := &Panes{rex: rex, tmux: tmux, limit: 5 * time.Second}
	for _, pane := range [][2]string{{"rex", "--help"}, {"rex", ""}, {"tmux", "work:0"}, {"tmux", ""}, {"tmux", "%3;kill-server"}, {"zsh", "%3"}} {
		if panes.Type(pane[0], pane[1], "@/w/a.md") == nil {
			t.Errorf("%q took it", pane)
		}
	}
	if asked := rexAsked() + tmuxAsked(); asked != "" {
		t.Fatalf("something was run: %q", asked)
	}
}

// tmux says nothing went wrong in either case, and the text is gone.
func TestATmuxPaneThatWouldNotShowItIsRefused(t *testing.T) {
	for state, why := range map[string]string{"10": "scrolled back", "01": "no longer", "": "no longer"} {
		tmux, asked := fake(t, "tmux", "echo '"+state+"'")
		err := (&Panes{tmux: tmux, limit: 5 * time.Second}).Type("tmux", "%3", "@/w/a.md")
		if err == nil || !strings.Contains(err.Error(), why) {
			t.Errorf("state %q: %v", state, err)
		}
		if strings.Contains(asked(), "send-keys") {
			t.Errorf("state %q: typed anyway", state)
		}
	}
}

func TestAProgramThatDoesNotAnswerIsGivenUpOn(t *testing.T) {
	// The child keeps the output open after the script itself is ended.
	rex, _ := fake(t, "rex", "sleep 20 & wait")
	panes := &Panes{rex: rex, limit: 200 * time.Millisecond}
	started := time.Now()
	if got := panes.List(); len(got) != 0 {
		t.Fatalf("panes = %+v", got)
	}
	err := panes.Type("rex", "block:aaaaaa111111", "@/w/a.md")
	if err == nil || !strings.Contains(err.Error(), "may have") {
		t.Fatalf("err = %v", err)
	}
	if took := time.Since(started); took > 5*time.Second {
		t.Fatalf("took %v", took)
	}
}

func TestARefusalKeepsWhatTheProgramSaid(t *testing.T) {
	rex, _ := fake(t, "rex", "echo 'Error: block is gone' >&2; echo 'Usage: rex send' >&2; exit 1")
	err := (&Panes{rex: rex, limit: 5 * time.Second}).Type("rex", "block:aaaaaa111111", "@/w/a.md")
	if err == nil || err.Error() != "rex: block is gone" {
		t.Fatalf("err = %v", err)
	}
}

func TestAProgramIsFoundWhereFindersPathDoesNotLook(t *testing.T) {
	tmux, _ := fake(t, "tmux", "")
	dir := filepath.Dir(tmux)
	if got := find("tmux", "/nowhere:relative:", []string{filepath.Join(dir, "none"), tmux}); got != tmux {
		t.Fatalf("found %q", got)
	}
	if got := find("tmux", dir, nil); got != tmux {
		t.Fatalf("found %q on PATH", got)
	}
	if err := os.Chmod(tmux, 0o644); err != nil {
		t.Fatal(err)
	}
	if got := find("tmux", dir, []string{tmux, dir}); got != "" {
		t.Fatalf("found %q, which cannot run", got)
	}
}

// Claude Code runs under its version number, and others as the "node" they are
// written for, while the title they give the pane says what they are.
func TestATmuxPaneIsCalledWhatTheProgramInItSays(t *testing.T) {
	tmux, asked := fake(t, "tmux", `printf '%s\n' '%1:w:0.0:2.1.358:✳ Claude Code' '%2:w:0.1:node:⠦ proj: a' '%3:w:0.2:zsh:'`)
	var titles []string
	for _, pane := range (&Panes{tmux: tmux, limit: 5 * time.Second}).List() {
		titles = append(titles, pane.Title)
	}
	if want := []string{"✳ Claude Code", "⠦ proj: a (node)", "zsh"}; !slices.Equal(titles, want) {
		t.Fatalf("got %q, want %q", titles, want)
	}
	// A pane nobody named has the computer's name.
	if !strings.Contains(asked(), "#{==:#{pane_title},#{host}}") {
		t.Errorf("tmux was asked %q", asked())
	}
}
