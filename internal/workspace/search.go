package workspace

import (
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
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

// searchWorkers is how many documents are read at once. A search is almost all
// waiting on the file system - opening each document through the checked path
// costs far more than matching its text - so the reads overlap well. Measured
// on 5,000 documents of 5 KB: one at a time took 830ms, past the budget; eight
// at a time took 230ms. Sixteen gained little more.
const searchWorkers = 8

// Search finds the query in the workspace's documents, case-insensitively and
// with both sides composed (NFC), since macOS hands back names and often text
// decomposed while the field holds what was typed. Documents are read through
// the same checked path as opening one, from the list the last scan made, so a
// search reaches nothing a reader could not open; one that cannot be read -
// gone, too large, not UTF-8 - is passed over rather than failing the search.
//
// Documents are read several at a time but reported in the order of the tree,
// so the first results are always the same ones whichever read finished first.
// Reading only looks at the service, never changes it, and the caller holds the
// lock every change takes, so the reads cannot see the workspace move.
func (s *Service) Search(query string) (SearchResult, error) {
	wanted := strings.ToLower(norm.NFC.String(strings.TrimSpace(query)))
	result := SearchResult{Matches: []SearchMatch{}, Complete: true}
	if wanted == "" || s.root == "" {
		return result, nil
	}
	// The root is checked once on each side of the search rather than per
	// document; between, every folder is opened against the root's identity,
	// so a root swapped for another folder mid-search is never read.
	if err := s.validateWorkspaceRoot(); err != nil {
		return result, err
	}
	entries := documentEntries(s.lastSnapshot.Tree)
	found := s.searchDocuments(entries, wanted, time.Now().Add(searchBudget))
	if err := s.validateWorkspaceRoot(); err != nil {
		return SearchResult{Matches: []SearchMatch{}}, err
	}
	for index := range entries {
		if found[index] == nil {
			// Not reached before the budget ran out, or before enough was found.
			result.Complete = false
			break
		}
		for _, match := range *found[index] {
			result.Matches = append(result.Matches, match)
			if len(result.Matches) >= searchMatchLimit {
				// Stopping inside a document leaves its later lines unsearched.
				result.Complete = false
				return result, nil
			}
		}
	}
	return result, nil
}

// searchDocuments reads documents, a folder's batch at a time, until each is
// searched, the deadline passes, or the documents searched from the start of
// the tree hold enough matches. A nil entry was not searched.
func (s *Service) searchDocuments(entries []Entry, wanted string, deadline time.Time) []*[]SearchMatch {
	found := make([]*[]SearchMatch, len(entries))
	batches := s.searchBatches(entries)
	var (
		next     atomic.Int64
		enough   atomic.Bool
		frontier sync.Mutex
		// Every document before reached has been searched; matched counts what
		// they found. Once that is enough, nothing later can be shown.
		reached int
		matched int
		workers sync.WaitGroup
	)
	keepGoing := func() bool { return !enough.Load() && !time.Now().After(deadline) }
	record := func(index int, matches []SearchMatch) bool {
		frontier.Lock()
		found[index] = &matches
		for reached < len(entries) && found[reached] != nil {
			matched += len(*found[reached])
			reached++
		}
		if matched >= searchMatchLimit {
			enough.Store(true)
		}
		frontier.Unlock()
		return keepGoing()
	}
	for range min(searchWorkers, len(batches)) {
		workers.Add(1)
		go func() {
			defer workers.Done()
			for {
				at := int(next.Add(1) - 1)
				if at >= len(batches) || !keepGoing() {
					return
				}
				s.searchBatchDocuments(batches[at], entries, wanted, record)
			}
		}()
	}
	workers.Wait()
	return found
}

func matchLines(entry Entry, content, wanted string) []SearchMatch {
	var matches []SearchMatch
	for number, line := range lineBreak.Split(content, -1) {
		composed := norm.NFC.String(line)
		at := strings.Index(strings.ToLower(composed), wanted)
		if at < 0 {
			continue
		}
		matches = append(matches, SearchMatch{
			Path: entry.Path, Relative: entry.Relative, Name: entry.Name,
			Line: number + 1, Text: snippet(composed, at),
		})
		if len(matches) >= searchMatchLimit {
			break
		}
	}
	return matches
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
