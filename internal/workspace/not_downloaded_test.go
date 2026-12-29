package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Reading a document that is only in the cloud downloads it: one search would
// bring a whole folder down, and wait for each.
func TestASearchPassesOverWhatIsNotDownloadedAndSaysSo(t *testing.T) {
	root := t.TempDir()
	for _, name := range []string{"here.md", "cloud-1.md", "cloud-2.md"} {
		if err := os.WriteFile(filepath.Join(root, name), []byte("plan\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	notDownloaded = func(_ *saveDirectory, name string) bool { return strings.HasPrefix(name, "cloud") }
	t.Cleanup(func() { notDownloaded = onlyInTheCloud })
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	search := service.StartSearch("plan", SearchOptions{})
	if _, err := service.ContinueSearch(search); err != nil {
		t.Fatal(err)
	}

	result := search.Result()
	if len(result.Matches) != 1 || result.Matches[0].Name != "here.md" || result.NotDownloaded != 2 || !result.Complete {
		t.Fatalf("%+v", result)
	}
	// Opening one is the reader's choice, and downloads it.
	if document, err := service.Read(filepath.Join(root, "cloud-1.md")); err != nil || document.Content != "plan\n" {
		t.Fatalf("%q %v", document.Content, err)
	}
}

func TestAnOrdinaryDocumentIsDownloaded(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "here.md"), nil, 0o644); err != nil {
		t.Fatal(err)
	}
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	if onlyInTheCloud(directory, "here.md") || onlyInTheCloud(directory, "gone.md") {
		t.Fatal("a document on this Mac was taken for one that is not")
	}
}
