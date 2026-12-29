package workspace

import (
	"path/filepath"
	"slices"
	"strings"

	"golang.org/x/text/unicode/norm"
)

// orderedEntry is an entry with the name it is ordered by, worked out once
// rather than at every comparison.
type orderedEntry struct {
	entry Entry
	key   string
}

// sortWorkspaceEntries orders entries as the tree draws them: folders first,
// then by name, ignoring case and counting numbers by their value, so
// "Chapter 2" comes before "Chapter 10". A document goes by its name without
// the extension, which the tree does not draw. Names are compared composed
// (NFC): one folder can hold Hangul written both ways, and compared as stored
// every decomposed name came before every composed one.
func sortWorkspaceEntries(entries []Entry) {
	ordered := make([]orderedEntry, len(entries))
	for index, entry := range entries {
		name := entry.Name
		if !entry.IsDir {
			name = strings.TrimSuffix(name, filepath.Ext(name))
		}
		ordered[index] = orderedEntry{entry: entry, key: strings.ToLower(composed(name))}
	}
	slices.SortFunc(ordered, func(left, right orderedEntry) int {
		if left.entry.IsDir != right.entry.IsDir {
			if left.entry.IsDir {
				return -1
			}
			return 1
		}
		if order := compareCounting(left.key, right.key); order != 0 {
			return order
		}
		// "01" and "1" count the same, as do names differing only in case or in
		// extension: settled by how they are written, so the order never varies.
		if order := strings.Compare(left.key, right.key); order != 0 {
			return order
		}
		return strings.Compare(left.entry.Name, right.entry.Name)
	})
	for index := range ordered {
		entries[index] = ordered[index].entry
	}
}

// compareCounting compares two names, taking each run of digits as one number.
// The runs are compared as text, so a number of any length has a value.
func compareCounting(left, right string) int {
	for left != "" && right != "" {
		leftDigits, rightDigits := leadingDigits(left), leadingDigits(right)
		if leftDigits > 0 && rightDigits > 0 {
			leftNumber := strings.TrimLeft(left[:leftDigits], "0")
			rightNumber := strings.TrimLeft(right[:rightDigits], "0")
			if len(leftNumber) != len(rightNumber) {
				return len(leftNumber) - len(rightNumber)
			}
			if order := strings.Compare(leftNumber, rightNumber); order != 0 {
				return order
			}
			left, right = left[leftDigits:], right[rightDigits:]
			continue
		}
		// Bytes of UTF-8 order as the characters they spell.
		if left[0] != right[0] {
			return int(left[0]) - int(right[0])
		}
		left, right = left[1:], right[1:]
	}
	return len(left) - len(right)
}

func leadingDigits(text string) int {
	count := 0
	for count < len(text) && text[count] >= '0' && text[count] <= '9' {
		count++
	}
	return count
}

func composed(name string) string { return norm.NFC.String(name) }
