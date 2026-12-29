package workspace

import (
	"strings"
	"testing"

	"golang.org/x/text/unicode/norm"
)

func sortedNames(names ...string) string {
	entries := make([]Entry, len(names))
	for index, name := range names {
		entries[index] = Entry{Name: name}
	}
	sortWorkspaceEntries(entries)
	got := make([]string, len(entries))
	for index, entry := range entries {
		got[index] = norm.NFC.String(entry.Name)
	}
	return strings.Join(got, "|")
}

func TestEntriesAreOrderedAsAReaderCounts(t *testing.T) {
	cases := map[string][2]string{
		"numbers by value": {
			sortedNames("Chapter 10.md", "chapter 2.md", "Chapter 1.md"),
			"Chapter 1.md|chapter 2.md|Chapter 10.md",
		},
		"dates": {
			sortedNames("2026-10-01.md", "2026-9-30.md", "2025-12-31.md"),
			"2025-12-31.md|2026-9-30.md|2026-10-01.md",
		},
		"numbers longer than any integer": {
			sortedNames("9"+strings.Repeat("0", 40)+".md", "10.md", "1"+strings.Repeat("0", 41)+".md"),
			"10.md|9" + strings.Repeat("0", 40) + ".md|1" + strings.Repeat("0", 41) + ".md",
		},
		"one value written two ways": {
			sortedNames("1.md", "01.md", "001.md"),
			"001.md|01.md|1.md",
		},
		// The tree draws a document without its extension, so the extension must
		// not decide where it goes: "." sorts after a space and a hyphen.
		"a name before the names that continue it": {
			sortedNames("note 2.md", "note-a.md", "note.md"),
			"note.md|note 2.md|note-a.md",
		},
	}
	for name, check := range cases {
		if check[0] != check[1] {
			t.Errorf("%s:\ngot  %s\nwant %s", name, check[0], check[1])
		}
	}
}

// A folder can hold names written both ways: Finder and older tools decompose
// Hangul, most others do not. Compared as stored, every decomposed name came
// before every composed one.
func TestComposedAndDecomposedHangulAreOrderedTogether(t *testing.T) {
	got := sortedNames(norm.NFD.String("하루.md"), "나무.md", norm.NFD.String("다리.md"), "가지.md")
	if want := "가지.md|나무.md|다리.md|하루.md"; got != want {
		t.Fatalf("got  %s\nwant %s", got, want)
	}
}

func TestFoldersStayAheadOfDocuments(t *testing.T) {
	entries := []Entry{{Name: "1.md"}, {Name: "10", IsDir: true}, {Name: "9", IsDir: true}}
	sortWorkspaceEntries(entries)
	if entries[0].Name != "9" || entries[1].Name != "10" || entries[2].Name != "1.md" {
		t.Fatalf("%#v", entries)
	}
}
