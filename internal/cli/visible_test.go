package cli

import (
	"strings"
	"testing"

	"MDWN/internal/control"
)

// A file's name is whatever a program made it, and a terminal obeys some of
// what it is sent: the clipboard can be set, and a line forged.
func TestNothingFromADocumentCommandsTheTerminal(t *testing.T) {
	term := newTerminal(t)
	nasty := "/w/a\x1b]52;c;aGk=\a\n* /w/forged.md (saved)\u202e\u009b.md"
	term.app(t, func(_ *control.Desk, asked control.Asked) control.Answer {
		switch asked.Command {
		case control.Current:
			return control.Answer{State: &control.State{Running: true, Workspace: nasty, Document: nasty,
				Comparing: []string{nasty, nasty}, Tabs: []control.Tab{{Path: nasty, Save: "saved"}}}}
		case control.Selection:
			return control.Answer{Selection: &control.SelectionText{Path: nasty, StartLine: 1, EndLine: 2, Text: "one\ttwo\n\x1b[31m회의\u202e"}}
		}
		return control.Answer{Failure: nasty}
	})
	check := func(what, said string, lines int) {
		t.Helper()
		if strings.ContainsAny(said, "\x1b\a\u202e\u009b") || strings.Count(said, "\n") != lines {
			t.Errorf("%s: %q", what, said)
		}
	}
	_, out, _ := term.run("current")
	check("current", out, 6)
	_, out, said := term.run("selection")
	if out != "one\ttwo\n\x1b[31m회의\u202e\n" {
		t.Errorf("a pipe is given the text as it is, not %q", out)
	}
	check("selection's place", said, 1)
	term.Terminal = true
	_, out, _ = term.run("selection")
	check("selection on a terminal", out, 2)
	if !strings.Contains(out, `one	two`) || !strings.Contains(out, `\x1b[31m회의\u202e`) {
		t.Errorf("%q", out)
	}
	term.write(t, "note.md")
	_, _, said = term.run("note.md")
	check("a failure", said, 1)
}
