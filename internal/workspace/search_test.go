package workspace

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"golang.org/x/text/unicode/norm"
)

func searchWorkspace(t *testing.T, files map[string]string) *Service {
	t.Helper()
	root := resolvedTempDir(t)
	for name, content := range files {
		path := filepath.Join(root, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	return service
}

func TestSearchFindsEachMatchingLineWithItsNumber(t *testing.T) {
	service := searchWorkspace(t, map[string]string{
		"a.md":       "# Plan\r\nnothing here\r\nThe PLAN is set\r\n",
		"notes/b.md": "plan b\n",
		"c.md":       "unrelated\n",
	})

	result, err := service.Search("plan", SearchOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if !result.Complete {
		t.Fatal("a small workspace was not searched to the end")
	}
	got := map[string][]int{}
	for _, match := range result.Matches {
		got[match.Relative] = append(got[match.Relative], match.Line)
	}
	if len(got) != 2 || len(got["a.md"]) != 2 || got["a.md"][1] != 3 || got[filepath.Join("notes", "b.md")][0] != 1 {
		t.Fatalf("matches: %#v", result.Matches)
	}
}

// macOS hands text back decomposed; the field holds what was typed.
func TestSearchMatchesDecomposedHangulWithAComposedQuery(t *testing.T) {
	service := searchWorkspace(t, map[string]string{"note.md": norm.NFD.String("회의록 정리\n")})

	result, _ := service.Search("회의", SearchOptions{})
	if len(result.Matches) != 1 || result.Matches[0].Text != "회의록 정리" {
		t.Fatalf("matches: %#v", result.Matches)
	}
}

func TestSearchPassesOverADocumentItCannotRead(t *testing.T) {
	service := searchWorkspace(t, map[string]string{"bad.md": "plan \xff\n", "good.md": "plan\n"})

	result, err := service.Search("plan", SearchOptions{})
	if err != nil || len(result.Matches) != 1 || result.Matches[0].Name != "good.md" {
		t.Fatalf("matches: %#v %v", result.Matches, err)
	}
}

func TestSearchSaysWhenItStoppedEarly(t *testing.T) {
	service := searchWorkspace(t, map[string]string{"many.md": strings.Repeat("plan\n", searchMatchLimit+5)})

	result, _ := service.Search("plan", SearchOptions{})
	if result.Complete || len(result.Matches) != searchMatchLimit {
		t.Fatalf("complete=%v matches=%d", result.Complete, len(result.Matches))
	}

	previous := searchBudget
	searchBudget = 0
	defer func() { searchBudget = previous }()
	time.Sleep(time.Millisecond)
	result, _ = service.Search("plan", SearchOptions{})
	if result.Complete {
		t.Fatal("a search past its time budget claimed to be complete")
	}
}

// Search is one slice of a search, which is all a small workspace takes.
func (s *Service) Search(query string, options SearchOptions) (SearchResult, error) {
	search := s.StartSearch(query, options)
	if _, err := s.ContinueSearch(search); err != nil {
		return search.Result(), err
	}
	return search.Result(), nil
}

func TestSearchKeepsTheMatchInALongLine(t *testing.T) {
	line := strings.Repeat("a", 500) + " needle " + strings.Repeat("b", 500)
	service := searchWorkspace(t, map[string]string{"long.md": line + "\n"})

	result, _ := service.Search("needle", SearchOptions{})
	if len(result.Matches) != 1 || !strings.Contains(result.Matches[0].Text, "needle") ||
		len([]rune(result.Matches[0].Text)) > snippetRunes+2 {
		t.Fatalf("snippet: %q", result.Matches[0].Text)
	}
}

func TestSearchWithNothingTypedFindsNothing(t *testing.T) {
	service := searchWorkspace(t, map[string]string{"a.md": "text\n"})

	result, err := service.Search("   ", SearchOptions{})
	if err != nil || len(result.Matches) != 0 || !result.Complete {
		t.Fatalf("%#v %v", result, err)
	}
}

// Documents are read several at a time; what is shown must not depend on
// which read finished first, or the same search would show different results.
func TestSearchShowsTheFirstResultsInTheOrderOfTheTree(t *testing.T) {
	files := map[string]string{}
	for index := 0; index < 60; index++ {
		files[fmt.Sprintf("%02d.md", index)] = strings.Repeat("plan\n", 7)
	}
	service := searchWorkspace(t, files)
	var want []string
	for _, entry := range documentEntries(service.lastSnapshot.Tree) {
		for line := 1; line <= 7 && len(want) < searchMatchLimit; line++ {
			want = append(want, fmt.Sprintf("%s:%d", entry.Relative, line))
		}
	}

	for range 5 {
		result, _ := service.Search("plan", SearchOptions{})
		var got []string
		for _, match := range result.Matches {
			got = append(got, fmt.Sprintf("%s:%d", match.Relative, match.Line))
		}
		if result.Complete || strings.Join(got, " ") != strings.Join(want, " ") {
			t.Fatalf("complete=%v\ngot  %v\nwant %v", result.Complete, got, want)
		}
	}
}

func TestSearchFindsAMatchInEveryDocumentOfALargeFolder(t *testing.T) {
	files := map[string]string{}
	for index := 0; index < 150; index++ {
		files[fmt.Sprintf("d%d/%03d.md", index%7, index)] = "nothing\nplan\n"
	}
	service := searchWorkspace(t, files)

	result, _ := service.Search("plan", SearchOptions{})

	if !result.Complete || len(result.Matches) != 150 {
		t.Fatalf("complete=%v matches=%d", result.Complete, len(result.Matches))
	}
}

// A result is drawn on one line about 36 Hangul syllables wide, and what does
// not fit is cut off its end. A match further along was found but not visible.
func TestSearchShowsTheMatchNearTheStartOfItsResult(t *testing.T) {
	for name, line := range map[string]string{
		"a line within the limit": strings.Repeat("가", 100) + " 회의록",
		"a line past the limit":   strings.Repeat("가", 500) + " 회의록 " + strings.Repeat("나", 500),
		"an indented line":        strings.Repeat(" ", 60) + strings.Repeat("가", 90) + " 회의록",
	} {
		service := searchWorkspace(t, map[string]string{"long.md": line + "\n"})
		result, _ := service.Search("회의록", SearchOptions{})
		if len(result.Matches) != 1 {
			t.Fatalf("%s: %#v", name, result.Matches)
		}
		before, _, found := strings.Cut(result.Matches[0].Text, "회의록")
		if !found || len([]rune(before)) > 20 || !strings.HasPrefix(before, "…") {
			t.Errorf("%s: %q", name, result.Matches[0].Text)
		}
	}
}

func TestSearchShowsAShortLineWhole(t *testing.T) {
	service := searchWorkspace(t, map[string]string{"a.md": "  - the meeting is on Monday\n"})
	result, _ := service.Search("monday", SearchOptions{})
	if len(result.Matches) != 1 || result.Matches[0].Text != "- the meeting is on Monday" {
		t.Fatalf("%#v", result.Matches)
	}
}
