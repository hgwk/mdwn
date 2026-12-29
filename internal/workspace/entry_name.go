package workspace

import (
	"errors"
	"path/filepath"
	"strings"
)

// One sentence used to cover all of these, and a reader could not tell which
// rule they had broken: "notes/todo.md", ".env" and an empty field all answered
// "name must be one visible file or folder name". Each mistake asks for
// something different - choose the folder separately, pick a visible name, type
// anything at all - and the move guard above already insists on that
// distinction for its own two.
func validName(requested string) (string, error) {
	name := strings.TrimSpace(requested)
	if name == "" {
		return "", errors.New("choose a name")
	}
	// "." and ".." are covered by the same rule and want the same sentence: both
	// begin with a dot, and neither is a name this app will create.
	if strings.HasPrefix(name, ".") {
		return "", errors.New("a name cannot begin with a dot")
	}
	// filepath.Base answers the question for the platform - a backslash divides
	// on Windows and is an ordinary character here.
	if filepath.Base(name) != name {
		return "", errors.New("a name cannot contain a slash")
	}
	return name, nil
}

// shortenNameInside bounds the name in a sentence this package did not write.
//
// The Trash refusal is AppKit's own - kept on purpose, because it names the file
// and explains the cause in the platform's words - and it embeds that name at
// whatever length it is. Every refusal composed here passes the name through
// shortName first; this one had no such step, so a 201 character name reached
// the reader's strip whole, 282 characters with the reason at the end of them.
//
// The name MDWN asked to trash is replaced with its short form rather than the
// sentence being parsed: the sentence is localised, and where it puts its quotes
// is not ours to assume.
func shortenNameInside(err error, name string) error {
	short := shortName(name)
	if short == name {
		return err
	}
	said := err.Error()
	replaced := strings.ReplaceAll(said, name, short)
	if replaced == said {
		return err
	}
	return errors.New(replaced)
}
