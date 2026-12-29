package workspace

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

// A folder's documents are read in batches under one open of the folder, yet
// a document listed after a subfolder still comes after that subfolder's.
func TestSearchKeepsTheTreeOrderAcrossFoldersReadInBatches(t *testing.T) {
	files := map[string]string{"z.md": "hit\n", "a.md": "hit\n"}
	for index := range 40 {
		files[fmt.Sprintf("m/%02d.md", index)] = "hit\n"
	}
	service := searchWorkspace(t, files)
	var want []string
	for _, entry := range documentEntries(service.lastSnapshot.Tree) {
		want = append(want, entry.Relative)
	}

	result, err := service.Search("hit", SearchOptions{})
	if err != nil || !result.Complete {
		t.Fatalf("search = %+v, %v", result, err)
	}
	if len(result.Matches) != len(want) {
		t.Fatalf("found %d of %d documents", len(result.Matches), len(want))
	}
	for index, match := range result.Matches {
		if match.Relative != want[index] {
			t.Fatalf("match %d is %s, the tree lists %s there", index, match.Relative, want[index])
		}
	}
}

func TestSearchBatchesHoldOneFolderAndNoMoreThanTheBatchSize(t *testing.T) {
	files := map[string]string{"top.md": ""}
	for index := range searchBatchSize + 5 {
		files[fmt.Sprintf("big/%02d.md", index)] = ""
	}
	service := searchWorkspace(t, files)
	entries := documentEntries(service.lastSnapshot.Tree)

	batches := service.searchBatches(entries)
	seen := 0
	for _, batch := range batches {
		if len(batch.indexes) > searchBatchSize {
			t.Fatalf("a batch holds %d documents", len(batch.indexes))
		}
		for _, index := range batch.indexes {
			if got := filepath.Dir(entries[index].Relative); got != batch.folder {
				t.Fatalf("%s is batched with folder %s", entries[index].Relative, batch.folder)
			}
			seen++
		}
	}
	if seen != len(entries) || len(batches) != 3 {
		t.Fatalf("%d batches covering %d of %d documents", len(batches), seen, len(entries))
	}
}

// The root is checked once around the search rather than per document, so a
// root that has gone is reported rather than read as a folder with no matches.
func TestSearchReportsAWorkspaceThatIsGone(t *testing.T) {
	service := searchWorkspace(t, map[string]string{"a.md": "hit\n"})
	if err := os.RemoveAll(service.root); err != nil {
		t.Fatal(err)
	}

	if _, err := service.Search("hit", SearchOptions{}); err == nil {
		t.Fatal("a search of a removed workspace succeeded")
	}
}

// A folder replaced after the scan is opened against the root's identity, so
// the stranger's documents are never read.
func TestSearchDoesNotReadAFolderSwappedForALink(t *testing.T) {
	service := searchWorkspace(t, map[string]string{"notes/a.md": "hit\n"})
	outside := resolvedTempDir(t)
	if err := os.WriteFile(filepath.Join(outside, "a.md"), []byte("hit\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	notes := filepath.Join(service.root, "notes")
	if err := os.RemoveAll(notes); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, notes); err != nil {
		t.Fatal(err)
	}

	result, err := service.Search("hit", SearchOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Matches) != 0 {
		t.Fatalf("read through a link out of the workspace: %+v", result.Matches)
	}
}
