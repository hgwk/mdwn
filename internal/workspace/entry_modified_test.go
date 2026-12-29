package workspace

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestTheListingSaysWhenADocumentLastChanged(t *testing.T) {
	root := resolvedTempDir(t)
	document := filepath.Join(root, "folder", "a.md")
	mustWrite(t, document, "a")
	when := time.UnixMilli(1_700_000_000_123)
	if err := os.Chtimes(document, when, when); err != nil {
		t.Fatal(err)
	}
	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatal(err)
	}
	folder := snapshot.Tree[0]
	if folder.Modified != 0 || folder.Children[0].Modified != when.UnixMilli() {
		t.Fatalf("folder %d, document %d, want 0 and %d", folder.Modified, folder.Children[0].Modified, when.UnixMilli())
	}
}
