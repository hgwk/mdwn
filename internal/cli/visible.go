package cli

import (
	"fmt"
	"strings"
	"unicode"
)

// visible writes out what a terminal would obey and not show: control
// characters, and those that turn the direction of the text around them. A
// file's name, and a document's text, are whatever some program made them.
func visible(text string) string { return written(text, "") }

// visibleText is the same for text of several lines, which keeps them.
func visibleText(text string) string { return written(text, "\n\t") }

func written(text, kept string) string {
	var shown strings.Builder
	for _, letter := range text {
		switch {
		case strings.ContainsRune(kept, letter) ||
			!unicode.IsControl(letter) && !unicode.Is(unicode.Bidi_Control, letter):
			shown.WriteRune(letter)
		case letter < 0x80:
			fmt.Fprintf(&shown, `\x%02x`, letter)
		default:
			fmt.Fprintf(&shown, `\u%04x`, letter)
		}
	}
	return shown.String()
}
