package workspace

import (
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

// SearchMatch is one line of one document that holds the query.
type SearchMatch struct {
	Path     string `json:"path"`
	Relative string `json:"relative"`
	Name     string `json:"name"`
	// Line is 1-based, counting any of \n, \r\n and \r as one break, which is how
	// the editor numbers lines whatever the file's own endings are.
	Line int    `json:"line"`
	Text string `json:"text"`
}

// SearchResult says whether every document was searched, so the interface can
// say "showing the first results" rather than imply there are no more.
type SearchResult struct {
	Matches  []SearchMatch `json:"matches"`
	Complete bool          `json:"complete"`
}

// How much one search may take. It runs under the lock saves wait on, so it is
// bounded by both what a reader can use and how long a save may be held up.
const searchMatchLimit = 200

var searchBudget = 300 * time.Millisecond

const snippetRunes = 160

var lineBreak = regexp.MustCompile(`\r\n|\r|\n`)

// Search finds the query in the workspace's documents, case-insensitively and
// with both sides composed (NFC), since macOS hands back names and often text
// decomposed while the field holds what was typed. Documents are read through
// the same checked path as opening one, from the list the last scan made, so a
// search reaches nothing a reader could not open; one that cannot be read -
// gone, too large, not UTF-8 - is passed over rather than failing the search.
func (s *Service) Search(query string) (SearchResult, error) {
	wanted := strings.ToLower(norm.NFC.String(strings.TrimSpace(query)))
	result := SearchResult{Matches: []SearchMatch{}, Complete: true}
	if wanted == "" || s.root == "" {
		return result, nil
	}
	deadline := time.Now().Add(searchBudget)
	for _, entry := range documentEntries(s.lastSnapshot.Tree) {
		if len(result.Matches) >= searchMatchLimit || time.Now().After(deadline) {
			result.Complete = false
			break
		}
		document, _, err := s.readResolvedDocument(entry.Path, openRefusal)
		if err != nil {
			continue
		}
		for number, line := range lineBreak.Split(document.Content, -1) {
			composed := norm.NFC.String(line)
			at := strings.Index(strings.ToLower(composed), wanted)
			if at < 0 {
				continue
			}
			result.Matches = append(result.Matches, SearchMatch{
				Path: entry.Path, Relative: entry.Relative, Name: entry.Name,
				Line: number + 1, Text: snippet(composed, at),
			})
			if len(result.Matches) >= searchMatchLimit {
				// Stopping inside a document leaves its later lines unsearched.
				result.Complete = false
				return result, nil
			}
		}
	}
	return result, nil
}

func documentEntries(entries []Entry) []Entry {
	var found []Entry
	for _, entry := range entries {
		if entry.IsDir {
			found = append(found, documentEntries(entry.Children)...)
		} else {
			found = append(found, entry)
		}
	}
	return found
}

// snippet is the line, trimmed, and when it is long, the stretch around the
// match so the match is never cut off the end of what is shown.
func snippet(line string, at int) string {
	runes := []rune(strings.TrimSpace(line))
	if len(runes) <= snippetRunes {
		return string(runes)
	}
	// The match's place in runes, counted on the untrimmed line and then moved
	// by what trimming took from the front.
	lead := utf8.RuneCountInString(line) - utf8.RuneCountInString(strings.TrimLeft(line, " \t"))
	start := max(0, min(utf8.RuneCountInString(line[:min(at, len(line))])-lead-snippetRunes/4, len(runes)-snippetRunes))
	text := string(runes[start : start+snippetRunes])
	if start > 0 {
		text = "…" + text
	}
	if start+snippetRunes < len(runes) {
		text += "…"
	}
	return text
}
