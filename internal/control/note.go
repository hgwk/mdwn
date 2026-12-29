package control

import (
	"errors"
	"fmt"
	"path/filepath"
	"strings"
	"unicode"
)

// How long what a program says beside a document may be, in characters. More
// than this belongs in the document, or in the terminal.
const (
	NoteLimit   = 300
	SenderLimit = 40
)

// blankBraille is a letter by its kind and draws nothing.
const blankBraille = '\u2800'

// Words are a program's own as the window may show them: one line of characters
// that can be seen. What would move the text around, reorder it or hide in it is
// left out. Too long is refused, not cut, so nobody acts on half a sentence.
func Words(name, typed string, limit int) (string, error) {
	var kept strings.Builder
	seen := false
	for _, letter := range typed {
		switch {
		case unicode.IsSpace(letter):
			kept.WriteByte(' ')
		case letter == '\u200c' || letter == '\u200d':
			kept.WriteRune(letter) // they join emoji, and letters in some scripts
		case unicode.IsControl(letter) || unicode.Is(unicode.Cf, letter) ||
			unicode.Is(unicode.Other_Default_Ignorable_Code_Point, letter) || letter == blankBraille:
		default:
			kept.WriteRune(letter)
			seen = seen || !unicode.IsMark(letter)
		}
	}
	if !seen {
		return "", fmt.Errorf("%s has no words in it", name)
	}
	words := strings.Join(strings.Fields(kept.String()), " ")
	if length := len([]rune(words)); length > limit {
		return "", fmt.Errorf("%s is %d characters long, and the most is %d", name, length, limit)
	}
	return words, nil
}

// check refuses a request the command would not make, and puts its words in the
// form the window may show. The command has done so already, but anything can
// write to the socket.
func (r *Request) check() error {
	if r.Command == Open && !filepath.IsAbs(r.Path) || r.Command == Diff && !(filepath.IsAbs(r.Path) && filepath.IsAbs(r.Other)) {
		return errors.New("a request names a whole path")
	}
	if r.Note == "" {
		r.From = "" // a name alone says nothing
		return nil
	}
	var err error
	if r.Note, err = Words("the note", r.Note, NoteLimit); err == nil && r.From != "" {
		r.From, err = Words("the sender", r.From, SenderLimit)
	}
	return err
}
