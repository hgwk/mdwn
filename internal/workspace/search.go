package workspace

import (
	"os"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode"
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
	// NotDownloaded is how many documents were passed over for being only in the
	// cloud, where reading one downloads it.
	NotDownloaded int `json:"notDownloaded"`
}

// How much one slice of a search may take: how long it can go on after a later
// search was asked for or another folder opened. The results are bounded by what
// a reader can use.
const searchMatchLimit = 200

var searchBudget = 300 * time.Millisecond

// How much of a line a result carries; how much of that is sure to be visible,
// about what the dialog fits of the widest letters, Hangul; and how much is
// kept ahead of a match brought into view.
const (
	snippetRunes   = 160
	snippetVisible = 32
	snippetLead    = 12
)

var lineBreak = regexp.MustCompile(`\r\n|\r|\n`)

// searchWorkers is how many documents are read at once. A search is almost all
// waiting on the file system - opening each document through the checked path
// costs far more than matching its text - so the reads overlap well. Measured
// on 5,000 documents of 5 KB: one at a time took 830ms, past the budget; eight
// at a time took 230ms. Sixteen gained little more.
const searchWorkers = 8

// Search is one search on its way through the workspace, a slice at a time so
// that it can be stopped in between. It goes through the
// documents the last scan had listed when it started.
type Search struct {
	wanted  searchTerm
	root    os.FileInfo
	entries []Entry
	// found is what each document holds, and nil for one not searched yet.
	found   []*[]SearchMatch
	batches []searchBatch
	// See SearchResult.NotDownloaded.
	notDownloaded atomic.Int64
}

// StartSearch looks for the query in the workspace's documents, case-insensitively unless
// the options say otherwise, with both sides composed (NFC), since macOS hands back names and often text
// decomposed while the field holds what was typed. Nothing is read until
// ContinueSearch.
func (s *Service) StartSearch(query string, options SearchOptions) *Search {
	search := &Search{wanted: newSearchTerm(query, options), root: s.rootInfo}
	if search.wanted.text == "" || s.root == "" {
		return search
	}
	search.entries = documentEntries(s.lastSnapshot.Tree)
	search.found = make([]*[]SearchMatch, len(search.entries))
	search.batches = s.searchBatches(search.entries)
	return search
}

// ContinueSearch searches for one more slice of time and says whether that was
// the last. Documents are read through the same checked path as opening one, so
// a search reaches nothing a reader could not open; one that cannot be read -
// gone, too large, not UTF-8 - is passed over rather than failing the search.
//
// Documents are read several at a time but reported in the order of the tree,
// so the first results are always the same ones whichever read finished first.
// It only looks at which folder is open, so a Reader can do it while the service
// goes on saving; a document then has the text of before the save or of after.
func (s *Service) ContinueSearch(search *Search) (bool, error) {
	if len(search.batches) == 0 {
		return true, nil
	}
	if s.rootInfo == nil || !os.SameFile(s.rootInfo, search.root) {
		// Another folder was opened since the slice before.
		return true, nil
	}
	// The root is checked once on each side of the slice rather than per
	// document; between, every folder is opened against the root's identity,
	// so a root swapped for another folder mid-search is never read.
	if err := s.validateWorkspaceRoot(); err != nil {
		return true, err
	}
	enough := s.searchDocuments(search, time.Now().Add(searchBudget))
	if err := s.validateWorkspaceRoot(); err != nil {
		search.found = make([]*[]SearchMatch, len(search.entries))
		return true, err
	}
	search.batches = unsearched(search.batches, search.found)
	return enough || len(search.batches) == 0, nil
}

// Result is what has been found so far, up to the first document not searched.
func (search *Search) Result() SearchResult {
	result := SearchResult{
		Matches: []SearchMatch{}, Complete: true, NotDownloaded: int(search.notDownloaded.Load()),
	}
	for _, matches := range search.found {
		if matches == nil {
			// Not reached before the time ran out, or before enough was found.
			result.Complete = false
			break
		}
		for _, match := range *matches {
			result.Matches = append(result.Matches, match)
			if len(result.Matches) >= searchMatchLimit {
				// Stopping inside a document leaves its later lines unsearched.
				result.Complete = false
				return result
			}
		}
	}
	return result
}

// searchDocuments reads documents, a folder's batch at a time, until each is
// searched, the deadline passes, or the documents searched from the start of
// the tree hold enough matches, which it reports.
func (s *Service) searchDocuments(search *Search, deadline time.Time) bool {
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
	advance := func() {
		for reached < len(search.found) && search.found[reached] != nil {
			matched += len(*search.found[reached])
			reached++
		}
		if matched >= searchMatchLimit {
			enough.Store(true)
		}
	}
	advance()
	record := func(index int, matches []SearchMatch) bool {
		frontier.Lock()
		search.found[index] = &matches
		advance()
		frontier.Unlock()
		return keepGoing()
	}
	for range min(searchWorkers, len(search.batches)) {
		workers.Add(1)
		go func() {
			defer workers.Done()
			for {
				at := int(next.Add(1) - 1)
				// The first batch is begun whatever the time, so that every slice
				// gets further than the one before.
				if at >= len(search.batches) || (at > 0 && !keepGoing()) {
					return
				}
				s.searchBatchDocuments(search, search.batches[at], record)
			}
		}()
	}
	workers.Wait()
	return enough.Load()
}

func matchLines(entry Entry, content string, wanted searchTerm) []SearchMatch {
	var matches []SearchMatch
	for number, line := range lineBreak.Split(content, -1) {
		composed := norm.NFC.String(line)
		compared := wanted.options.comparable(composed)
		at := wanted.find(compared)
		if at < 0 {
			continue
		}
		matches = append(matches, SearchMatch{
			Path: entry.Path, Relative: entry.Relative, Name: entry.Name,
			Line: number + 1,
			// Counted in runes, which lowering a letter keeps while its bytes may
			// change.
			Text: snippet(composed, utf8.RuneCountInString(compared[:at]), utf8.RuneCountInString(wanted.text)),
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

// snippet is the line, trimmed, or the stretch of it around the match, which
// starts at the given rune of the line. A result is drawn on one line and cut
// off where the dialog ends, so a match further along than that is brought
// near the start: found and not visible, it reads as a wrong result.
func snippet(line string, at, length int) string {
	fromStart := strings.TrimLeftFunc(line, unicode.IsSpace)
	at -= utf8.RuneCountInString(line) - utf8.RuneCountInString(fromStart)
	runes := []rune(strings.TrimSpace(line))
	start := 0
	if at+length > snippetVisible {
		start = max(0, at-snippetLead)
	}
	end := min(len(runes), start+snippetRunes)
	text := string(runes[start:end])
	if start > 0 {
		text = "…" + text
	}
	if end < len(runes) {
		text += "…"
	}
	return text
}
