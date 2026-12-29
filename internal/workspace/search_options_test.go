package workspace

import (
	"path/filepath"
	"testing"
)

func TestSearchOptions(t *testing.T) {
	const decomposed = "\u1112\u116c\u110b\u1174" // 회의, as macOS may store it
	for _, test := range []struct {
		name, line, query string
		options           SearchOptions
		want              bool
	}{
		{"case is ignored by default", "The Plan", "plan", SearchOptions{}, true},
		{"case can be matched", "The Plan", "plan", SearchOptions{MatchCase: true}, false},
		{"the same case matches", "The Plan", "Plan", SearchOptions{MatchCase: true}, true},
		{"part of a word is found by default", "planning", "plan", SearchOptions{}, true},
		{"part of a word is not a word", "planning a floorplan", "plan", SearchOptions{WholeWord: true}, false},
		{"a word later in the line", "planning the plan.", "plan", SearchOptions{WholeWord: true}, true},
		{"digits and _ belong to a word", "plan2 plan_b", "plan", SearchOptions{WholeWord: true}, false},
		{"Markdown marks do not", "**plan**", "plan", SearchOptions{WholeWord: true}, true},
		{"a query that starts with a mark", "see#plan", "#plan", SearchOptions{WholeWord: true}, true},
		{"several words", "the plan today", "plan today", SearchOptions{WholeWord: true}, true},
		{"Hangul between spaces", "오늘 회의 있음", "회의", SearchOptions{WholeWord: true}, true},
		{"Hangul inside a longer word", "회의록", "회의", SearchOptions{WholeWord: true}, false},
		{"Hangul with a particle", "회의를 한다", "회의", SearchOptions{WholeWord: true}, false},
		{"a decomposed word", decomposed + " 있음", "회의", SearchOptions{MatchCase: true, WholeWord: true}, true},
		{"a letter with a mark of its own", "cafe\u0323", "cafe", SearchOptions{WholeWord: true}, false},
		{"both", "plan PLANS", "PLAN", SearchOptions{MatchCase: true, WholeWord: true}, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			root := t.TempDir()
			mustWrite(t, filepath.Join(root, "a.md"), test.line)
			service := NewService()
			if _, err := service.Open(root); err != nil {
				t.Fatal(err)
			}
			result, err := service.Search(test.query, test.options)
			if err != nil || (len(result.Matches) == 1) != test.want {
				t.Fatalf("Search(%q, %+v) in %q = %+v, %v", test.query, test.options, test.line, result.Matches, err)
			}
		})
	}
}
