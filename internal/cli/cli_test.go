package cli

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"MDWN/internal/control"
)

type terminal struct {
	Environment
	out, err bytes.Buffer
	socket   string
	starts   atomic.Int32
}

func newTerminal(t *testing.T) *terminal {
	t.Helper()
	folder, err := os.MkdirTemp("/tmp", "mdwn")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(folder) })
	folder, _ = filepath.EvalSymlinks(folder)
	term := &terminal{socket: filepath.Join(folder, "s.sock")}
	for _, each := range []string{"home", "work"} {
		if err := os.Mkdir(filepath.Join(folder, each), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	term.Environment = Environment{
		Version: "1.2.3", Stdout: &term.out, Stderr: &term.err,
		CurrentFolder: filepath.Join(folder, "work"), Home: filepath.Join(folder, "home"),
		Address:   func() (string, error) { return term.socket, nil },
		StartApp:  func(string) error { term.starts.Add(1); return errors.New("not in a test") },
		StartTime: 5 * time.Second,
	}
	return term
}

func (term *terminal) run(arguments ...string) (int, string, string) {
	term.out.Reset()
	term.err.Reset()
	status := Run(arguments, term.Environment)
	return status, term.out.String(), term.err.String()
}

func (term *terminal) write(t *testing.T, path string) string {
	t.Helper()
	if !filepath.IsAbs(path) {
		path = filepath.Join(term.CurrentFolder, path)
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("x\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

// app listens as MDWN does, answering with what window returns.
func (term *terminal) app(t *testing.T, window func(desk *control.Desk, asked control.Asked) control.Answer) {
	t.Helper()
	var desk *control.Desk
	desk = control.NewDesk(func() {
		for _, asked := range desk.Take() {
			go func() { desk.Reply(asked.ID, window(desk, asked)) }()
		}
	})
	server, err := control.Listen(term.socket, desk.Serve)
	if err != nil {
		t.Error(err)
		return
	}
	t.Cleanup(server.Close)
}

func TestStatusesAndStreams(t *testing.T) {
	term := newTerminal(t)
	for _, each := range []struct {
		arguments []string
		status    int
		out, err  string
	}{
		{[]string{"--help"}, 0, "Usage:", ""},
		{[]string{"diff", "--help"}, 0, "Usage:", ""},
		{[]string{"skill", "-h"}, 0, "Usage:", ""},
		{[]string{"--version"}, 0, "mdwn 1.2.3", ""},
		{[]string{"nonsense"}, 1, "", "does not exist"},
		{[]string{"--nonsense"}, 2, "", "unknown option"},
		{[]string{"open"}, 2, "", "usage"},
		{[]string{"a.md", "b.md"}, 2, "", "one path at a time; mdwn diff"},
		{[]string{"show", "a.md"}, 2, "", `"show" is not a command`},
		{[]string{"--json", "current"}, 2, "", "mdwn current --json"},
		{[]string{"skill", "install"}, 2, "", "usage"},
		{[]string{"current", "extra"}, 2, "", "usage"},
		{[]string{"--wait", "."}, 1, "", "folder"},
		{[]string{"current"}, 1, "", "not running"},
		{[]string{"current", "--json"}, 1, `{"running": false}`, ""},
		{[]string{"selection"}, 1, "", "not running"},
	} {
		status, out, err := term.run(each.arguments...)
		if status != each.status || !strings.Contains(out, each.out) || !strings.Contains(err, each.err) ||
			(each.out == "") != (out == "") || (each.err == "") != (err == "") {
			t.Errorf("%q gave %d\nout: %s\nerr: %s", each.arguments, status, out, err)
		}
	}
	if term.starts.Load() != 0 {
		t.Error("a command that shows the window started the app")
	}
}

func TestOpenAsksTheRunningApp(t *testing.T) {
	term := newTerminal(t)
	note := term.write(t, "note.md")
	asked := make(chan control.Asked, 2)
	term.app(t, func(_ *control.Desk, request control.Asked) control.Answer {
		asked <- request
		if request.Line == 9 {
			return control.Answer{Failure: "it was refused"}
		}
		return control.Answer{Path: request.Path}
	})
	if status, out, err := term.run("note.md:4"); status != 0 || out != "" || err != "" {
		t.Fatalf("%d %q %q", status, out, err)
	}
	if got := <-asked; got.Path != note || got.Line != 4 || got.IsDir || got.Wait {
		t.Fatalf("%+v", got)
	}
	if status, _, err := term.run("note.md:9"); status != 1 || !strings.Contains(err, "it was refused") {
		t.Fatalf("%d %q", status, err)
	}
}

func TestALineTheDocumentDoesNotHaveIsSaid(t *testing.T) {
	term := newTerminal(t)
	term.write(t, "note.md")
	term.app(t, func(_ *control.Desk, asked control.Asked) control.Answer {
		return control.Answer{Path: asked.Path, Line: min(asked.Line, 12)}
	})
	if status, out, err := term.run("note.md:12"); status != 0 || out != "" || err != "" {
		t.Fatalf("%d %q %q", status, out, err)
	}
	status, out, err := term.run("note.md:99999")
	if status != 0 || out != "" || !strings.Contains(err, "no line 99999") || !strings.Contains(err, "line 12") {
		t.Fatalf("%d %q %q", status, out, err)
	}
}

func TestOpenStartsTheAppOnceForCommandsRunTogether(t *testing.T) {
	term := newTerminal(t)
	term.write(t, "note.md")
	term.StartApp = func(string) error {
		term.starts.Add(1)
		time.AfterFunc(200*time.Millisecond, func() {
			term.app(t, func(_ *control.Desk, asked control.Asked) control.Answer { return control.Answer{Path: asked.Path} })
		})
		return nil
	}
	statuses := make(chan int, 4)
	for range 4 {
		env := term.Environment
		env.Stdout, env.Stderr = &bytes.Buffer{}, &bytes.Buffer{}
		go func() { statuses <- Run([]string{"note.md"}, env) }()
	}
	for range 4 {
		if status := <-statuses; status != 0 {
			t.Errorf("status %d", status)
		}
	}
	if starts := term.starts.Load(); starts != 1 {
		t.Errorf("the app was started %d times", starts)
	}
}

func TestWaitReturnsWhenTheTabCloses(t *testing.T) {
	term := newTerminal(t)
	term.write(t, "note.md")
	term.app(t, func(desk *control.Desk, asked control.Asked) control.Answer {
		time.AfterFunc(150*time.Millisecond, func() { desk.DocumentClosed(asked.ID, asked.Path) })
		return control.Answer{Path: asked.Path}
	})
	began := time.Now()
	if status, _, err := term.run("--wait", "note.md"); status != 0 || time.Since(began) < 150*time.Millisecond {
		t.Fatalf("%d %q after %v", status, err, time.Since(began))
	}
}

func TestCurrentAndSelection(t *testing.T) {
	term := newTerminal(t)
	state := control.State{
		Running: true, Workspace: "/w", Document: "/w/a & b.md", Line: 7, SelectionStart: 7, SelectionEnd: 9,
		Tabs: []control.Tab{{Path: "/w/a & b.md", Active: true, Save: "edited"}},
	}
	selected := &control.SelectionText{Path: "/w/a & b.md", StartLine: 7, EndLine: 9, Text: "하나\n둘", Unsaved: true}
	term.app(t, func(_ *control.Desk, asked control.Asked) control.Answer {
		if asked.Command == control.Current {
			return control.Answer{State: &state}
		}
		return control.Answer{Selection: selected}
	})
	status, out, _ := term.run("current", "--json")
	var got control.State
	if err := json.Unmarshal([]byte(out), &got); status != 0 || err != nil || got.Document != state.Document || len(got.Tabs) != 1 {
		t.Fatalf("%d %v %s", status, err, out)
	}
	if status, out, _ = term.run("current"); status != 0 || !strings.Contains(out, "Selected: lines 7-9") ||
		!strings.Contains(out, "* /w/a & b.md (edited)") {
		t.Fatalf("%d %s", status, out)
	}
	status, out, said := term.run("selection")
	if status != 0 || out != "하나\n둘\n" || !strings.Contains(said, "not on disk yet") {
		t.Fatalf("%d %q %q", status, out, said)
	}
	selected = nil
	if status, out, said = term.run("selection", "--json"); status != 1 || out != "{\"running\": true, \"selected\": false}\n" || said != "" {
		t.Fatalf("%d %q %q", status, out, said)
	}
}

func TestDiffNamesTwoDocuments(t *testing.T) {
	term := newTerminal(t)
	a, b := term.write(t, "a.md"), term.write(t, filepath.Join(term.Home, "b.md"))
	asked := make(chan control.Asked, 1)
	term.app(t, func(_ *control.Desk, each control.Asked) control.Answer {
		asked <- each
		return control.Answer{}
	})
	if status, _, said := term.run("diff", "a.md", "~/b.md"); status != 0 {
		t.Fatalf("%d %s", status, said)
	}
	if got := <-asked; got.Command != control.Diff || got.Path != a || got.Other != b {
		t.Fatalf("%+v", got)
	}
	for _, each := range []struct {
		status int
		said   string
		typed  []string
	}{
		{misuse, "usage: mdwn diff", []string{"diff", "a.md"}},
		{misuse, "unknown option", []string{"diff", "--wait", "a.md", "b.md"}},
		{notDone, "same document", []string{"diff", "a.md", "./a.md"}},
		{notDone, "is a folder", []string{"diff", "a.md", "."}},
		{notDone, "does not exist", []string{"diff", "--", "a.md", "-b.md"}},
	} {
		if status, _, said := term.run(each.typed...); status != each.status || !strings.Contains(said, each.said) {
			t.Errorf("%q: %d %q", each.typed, status, said)
		}
	}
}
