package workspace

import (
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
)

// Folders are scanned several at once; the tree must still hold every folder
// and document exactly once, each under its own parent, and the tallies kept
// by the folders scanned beside each other must add up.
func TestAScanOfManyFoldersAtOnceListsEachEntryOnceUnderItsParent(t *testing.T) {
	root := resolvedTempDir(t)
	links := 0
	for top := range 12 {
		for inner := range 6 {
			dir := filepath.Join(root, fmt.Sprintf("t%02d", top), fmt.Sprintf("i%d", inner), "deep")
			if err := os.MkdirAll(dir, 0o755); err != nil {
				t.Fatal(err)
			}
			for _, folder := range []string{dir, filepath.Dir(dir)} {
				if err := os.WriteFile(filepath.Join(folder, "n.md"), nil, 0o644); err != nil {
					t.Fatal(err)
				}
			}
			if err := os.Symlink(dir, filepath.Join(filepath.Dir(dir), "link")); err != nil {
				t.Fatal(err)
			}
			links++
		}
	}
	var want []string
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || path == root || entry.Type()&fs.ModeSymlink != 0 {
			return err
		}
		relative, _ := filepath.Rel(root, path)
		want = append(want, relative)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}

	for attempt := range 5 {
		snapshot, err := NewService().Open(root)
		if err != nil {
			t.Fatal(err)
		}
		var got []string
		var walk func(parent string, entries []Entry)
		walk = func(parent string, entries []Entry) {
			for _, entry := range entries {
				if filepath.Dir(entry.Relative) != parent {
					t.Fatalf("%s is listed under %s", entry.Relative, parent)
				}
				got = append(got, entry.Relative)
				walk(entry.Relative, entry.Children)
			}
		}
		walk(".", snapshot.Tree)
		sort.Strings(got)
		if strings.Join(got, "\n") != strings.Join(want, "\n") {
			t.Fatalf("attempt %d listed %d entries, the disk holds %d", attempt, len(got), len(want))
		}
		if snapshot.SkippedLinks != links {
			t.Fatalf("attempt %d counted %d links, there are %d", attempt, snapshot.SkippedLinks, links)
		}
	}
}
