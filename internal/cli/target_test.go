package cli

import (
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"golang.org/x/text/unicode/norm"
)

func TestWhatAnOpenNames(t *testing.T) {
	term := newTerminal(t)
	note := term.write(t, "note.md")
	spaced := term.write(t, "a folder/with space.md")
	colon := term.write(t, "at 10:30.md")
	numbered := term.write(t, "log.md:12")
	decomposed := term.write(t, norm.NFD.String("회의록.md"))
	hashed := term.write(t, "c#L3.md")
	atHome := term.write(t, filepath.Join(term.Home, "home.md"))
	for typed, want := range map[string]target{
		"note.md":                {path: note},
		"./note.md:12":           {path: note, line: 12},
		"note.md:12:3":           {path: note, line: 12},
		"note.md:0":              {path: note, line: 1},
		"note.md:3-9":            {path: note, line: 3},
		"note.md#L3":             {path: note, line: 3},
		"note.md#L3-9":           {path: note, line: 3},
		"note.md#L3-L9":          {path: note, line: 3},
		"c#L3.md":                {path: hashed},
		"a folder/with space.md": {path: spaced},
		"at 10:30.md":            {path: colon},
		"at 10:30.md:7":          {path: colon, line: 7},
		"회의록.md:2":               {path: decomposed, line: 2},
		"~/home.md":              {path: atHome},
		note + ":3":              {path: note, line: 3},
		".":                      {path: term.CurrentFolder, isDir: true},
		"a folder/../a folder/":  {path: filepath.Dir(spaced), isDir: true},
	} {
		if got, err := resolveTarget(typed, term.CurrentFolder, term.Home); err != nil || got != want {
			t.Errorf("%q names %+v (%v), want %+v", typed, got, err, want)
		}
	}
	for typed, reason := range map[string]string{
		"none.md": "does not exist in " + strconv.Quote(term.CurrentFolder), "none.md:3": "does not exist", "log.md:12": "not a Markdown document",
		"/none.md": `"/none.md" does not exist`, "list": "no such command",
	} {
		if got, err := resolveTarget(typed, term.CurrentFolder, term.Home); err == nil || !strings.Contains(err.Error(), reason) {
			t.Errorf("%q names %+v (%v), want: %s", typed, got, err, reason)
		}
	}
	_ = numbered
}
