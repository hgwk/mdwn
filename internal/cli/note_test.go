package cli

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"MDWN/internal/control"
)

func TestANoteGoesWithTheDocument(t *testing.T) {
	term := newTerminal(t)
	term.write(t, "plan.md")
	asked := make(chan control.Asked, 1)
	term.app(t, func(_ *control.Desk, each control.Asked) control.Answer {
		asked <- each
		return control.Answer{Path: each.Path}
	})
	if status, _, said := term.run("--from", "Claude", "--note", "3절만\n봐 주세요", "plan.md:4"); status != 0 {
		t.Fatalf("%d %s", status, said)
	}
	if got := <-asked; got.Note != "3절만 봐 주세요" || got.From != "Claude" || got.Line != 4 {
		t.Fatalf("%+v", got)
	}
	for _, each := range []struct {
		status int
		said   string
		typed  []string
	}{
		{misuse, "--note needs words", []string{"plan.md", "--note"}},
		{misuse, "no words in it", []string{"--note", " ", "plan.md"}},
		{misuse, "the most is 300", []string{"--note", strings.Repeat("a", 301), "plan.md"}},
		{misuse, "the most is 40", []string{"--note", "a", "--from", strings.Repeat("a", 41), "plan.md"}},
		{misuse, "--from goes with --note", []string{"--from", "Claude", "plan.md"}},
		{misuse, "--json goes with --wait", []string{"--json", "plan.md"}},
		{notDone, "--note needs a document", []string{"--note", "a", "."}},
		{notDone, "does not exist", []string{"--", "--note"}},
	} {
		if status, _, said := term.run(each.typed...); status != each.status || !strings.Contains(said, each.said) {
			t.Errorf("%q: %d %q", each.typed, status, said)
		}
	}
}

func TestWaitTellsWhatChangedInJSON(t *testing.T) {
	term := newTerminal(t)
	note := term.write(t, "note.md")
	var outcome *control.Outcome
	server, err := control.Listen(term.socket, func(_ context.Context, request control.Request, reply func(control.Answer)) {
		reply(control.Answer{Path: request.Path})
		reply(control.Answer{Path: request.Path, Closed: true, Outcome: outcome})
	})
	if err != nil {
		t.Fatal(err)
	}
	defer server.Close()

	if status, out, said := term.run("--wait", "--json", "note.md"); status != notDone || out != "" || !strings.Contains(said, "could not tell") {
		t.Fatalf("%d %q %q", status, out, said)
	}
	outcome = &control.Outcome{Path: note, Changed: true, Changes: []control.LineChange{{Line: 2, Lines: 0, Removed: 1}}}
	status, out, _ := term.run("--wait", "--json", "note.md")
	var got map[string]any
	if err := json.Unmarshal([]byte(out), &got); status != 0 || err != nil || got["changed"] != true || got["unreadable"] != false {
		t.Fatalf("%d %v %s", status, err, out)
	}
	if status, out, _ := term.run("--wait", "note.md"); status != 0 || out != "" {
		t.Fatalf("%d %q", status, out)
	}
}

// A program that hands over its file to edit leaves its terminal empty meanwhile,
// as Claude Code does, and Ctrl+C there ends the program.
func TestWaitSaysInATerminalWhatItWaitsFor(t *testing.T) {
	term := newTerminal(t)
	term.write(t, "note.md")
	term.app(t, func(desk *control.Desk, asked control.Asked) control.Answer {
		time.AfterFunc(20*time.Millisecond, func() { desk.DocumentClosed(asked.ID, asked.Path) })
		return control.Answer{Path: asked.Path}
	})
	for _, watched := range []bool{true, false} {
		term.Watched = watched
		status, out, err := term.run("--wait", "note.md")
		if said := err == "Close note.md in MDWN to come back here.\n"; status != 0 || out != "" || said != watched || (!watched && err != "") {
			t.Errorf("watched %v: %d %q %q", watched, status, out, err)
		}
	}
}
