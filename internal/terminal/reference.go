// Package terminal hands an agent running in a terminal pane a reference to a
// document: how one is written, which rex and tmux panes are open, and typing it
// on the input line of one of them.
//
// Nothing here presses Enter. A line break typed into a shell runs what is on
// the line, so only a reference is ever typed, with the words the reader wrote to
// go with it, and one holding a line break or any other control character is refused.
package terminal

import (
	"errors"
	"fmt"
	"path/filepath"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

var errControlCharacter = errors.New("the name holds a line break or another control character, which a terminal could act on")

var errShellCommand = errors.New("the name holds $( or a backtick, and a shell would run what comes after it")

// Reference names a document, and the lines from first to last of it when they
// are not 0, as Claude Code reads one in a prompt: @/w/note.md#L12-20.
//
// A path with a space goes in double quotes, lines and all, and so does one with
// anything a shell would act on, in case it is typed into one; single quotes and
// ":12-20" attach nothing. The form has no way to hold a "#" or a quotation mark
// in the path, so such a path is given in words for the agent to open itself.
func Reference(path string, first, last int) (string, error) {
	if !filepath.IsAbs(path) {
		return "", errors.New("only a whole path can be referred to")
	}
	if first < 0 || last < first || (first == 0) != (last == 0) {
		return "", errors.New("those lines are not in order")
	}
	// Finder and the disk give Hangul in pieces, which reads as something else
	// once typed into a terminal.
	path = norm.NFC.String(path)
	if err := typeable(path); err != nil {
		return "", err
	}
	if strings.Contains(path, "$(") || strings.Contains(path, "`") {
		return "", errShellCommand
	}
	quoted := strings.ContainsFunc(path, meansSomethingToAShell)
	if strings.ContainsAny(path, `#"`) {
		if quoted && !strings.Contains(path, `"`) {
			path = `"` + path + `"`
		}
		return path + inWords(first, last), nil
	}
	if quoted {
		return `@"` + path + fragment(first, last) + `"`, nil
	}
	return "@" + path + fragment(first, last), nil
}

func meansSomethingToAShell(r rune) bool {
	return !unicode.IsLetter(r) && !unicode.IsMark(r) && !unicode.IsNumber(r) && !strings.ContainsRune("/._-+,=@%:~#", r)
}

func fragment(first, last int) string {
	switch {
	case first == 0:
		return ""
	case first == last:
		return fmt.Sprintf("#L%d", first)
	}
	return fmt.Sprintf("#L%d-%d", first, last)
}

func inWords(first, last int) string {
	switch {
	case first == 0:
		return ""
	case first == last:
		return fmt.Sprintf(" line %d", first)
	}
	return fmt.Sprintf(" lines %d-%d", first, last)
}

// WithNote puts what the reader wrote after a reference, all on one line: a line
// break typed into a terminal sends what is before it.
func WithNote(reference, note string) string {
	return strings.TrimSpace(reference + " " + strings.Join(strings.Fields(norm.NFC.String(note)), " "))
}

// typeable refuses what a terminal would act on rather than show.
func typeable(text string) error {
	if !utf8.ValidString(text) || strings.ContainsFunc(text, func(r rune) bool {
		return unicode.IsControl(r) || r == '\u2028' || r == '\u2029'
	}) {
		return errControlCharacter
	}
	return nil
}
