package workspace

import (
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

// SearchOptions narrow a search. Neither is set unless the reader asks.
type SearchOptions struct {
	MatchCase bool `json:"matchCase"`
	// WholeWord leaves out matches that are part of a longer word.
	WholeWord bool `json:"wholeWord"`
}

// comparable is text as a search compares it: composed, and in one case unless
// the case is to match.
func (o SearchOptions) comparable(composed string) string {
	if o.MatchCase {
		return composed
	}
	return strings.ToLower(composed)
}

// searchTerm is what one search looks for.
type searchTerm struct {
	text    string
	options SearchOptions
}

func newSearchTerm(query string, options SearchOptions) searchTerm {
	return searchTerm{options.comparable(norm.NFC.String(strings.TrimSpace(query))), options}
}

// find is where in the comparable line the term first appears, or -1.
func (t searchTerm) find(line string) int {
	for from := 0; ; {
		at := strings.Index(line[from:], t.text)
		if at < 0 {
			return -1
		}
		at += from
		if !t.options.WholeWord || (wordEdge(line, at) && wordEdge(line, at+len(t.text))) {
			return at
		}
		_, size := utf8.DecodeRuneInString(line[at:])
		from = at + size
	}
}

// wordEdge says whether no word runs across the byte offset. Hangul is written
// in letters like any other, so a word there is what stands between spaces and
// punctuation, particle and all: telling 회의 from the 를 of 회의를 takes a
// dictionary, and the find in the editor and Unicode's own word boundaries
// (UAX #29) do not either.
func wordEdge(line string, at int) bool {
	before, _ := utf8.DecodeLastRuneInString(line[:at])
	after, _ := utf8.DecodeRuneInString(line[at:])
	return at == 0 || at == len(line) || !inWord(before) || !inWord(after)
}

func inWord(r rune) bool {
	return r == '_' || unicode.IsLetter(r) || unicode.IsNumber(r) || unicode.IsMark(r)
}
