package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A document is read whole into Go, re-encoded as a JSON string for the bridge,
// and then held again by the editor. Measured on this machine, one 128 MB file
// costs 661 MB of Go heap before the frontend takes its own copy, so a large
// enough file takes the whole app down with it. Refusing to open it is what
// keeps MDWN answering - and the file itself is never written, so nothing is lost.
func TestOpeningADocumentTooLargeToHoldIsRefused(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "huge.md")
	writeSized(t, path, MaxDocumentBytes+1)

	_, err := NewService().OpenFile(path)
	if !errors.Is(err, ErrTooLarge) {
		t.Fatalf("opening a document past the limit: got %v, want ErrTooLarge", err)
	}
	if !strings.Contains(err.Error(), "huge.md") {
		t.Fatalf("the refusal does not name the document: %q", err.Error())
	}
}

func TestReadingADocumentTooLargeToHoldIsRefused(t *testing.T) {
	root := t.TempDir()
	writeSized(t, filepath.Join(root, "small.md"), 16)
	path := filepath.Join(root, "huge.md")
	writeSized(t, path, MaxDocumentBytes+1)

	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatalf("open workspace: %v", err)
	}
	if _, err := service.Read(path); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("reading a document past the limit: got %v, want ErrTooLarge", err)
	}
}

// The limit must not refuse a document MDWN can hold. A file exactly at the
// limit is inside it.
func TestADocumentExactlyAtTheLimitStillOpens(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "edge.md")
	writeSized(t, path, MaxDocumentBytes)

	opened, err := NewService().OpenFile(path)
	if err != nil {
		t.Fatalf("a document exactly at the limit was refused: %v", err)
	}
	if len(opened.Document.Content) != MaxDocumentBytes {
		t.Fatalf("content length %d, want %d", len(opened.Document.Content), MaxDocumentBytes)
	}
}

// A workspace holding a document too large to open still lists it, because the
// tree reports what is on disk. The refusal belongs to opening it, not to seeing
// that it exists.
func TestAWorkspaceStillListsADocumentTooLargeToOpen(t *testing.T) {
	root := t.TempDir()
	writeSized(t, filepath.Join(root, "huge.md"), MaxDocumentBytes+1)

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatalf("open workspace: %v", err)
	}
	if len(snapshot.Tree) != 1 || snapshot.Tree[0].Name != "huge.md" {
		t.Fatalf("the tree does not list the oversized document: %+v", snapshot.Tree)
	}
}

// Duplicating reads the whole source into memory too, so the same limit applies
// there. Copying it byte for byte instead would be a different feature; refusing
// keeps the promise that MDWN never half-writes a document.
func TestDuplicatingADocumentTooLargeToHoldIsRefused(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "huge.md")
	writeSized(t, path, MaxDocumentBytes+1)

	service := NewService()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatalf("open workspace: %v", err)
	}
	if _, err := service.Duplicate(path, snapshot.Tree[0].Identity); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("duplicating a document past the limit: got %v, want ErrTooLarge", err)
	}
	if _, statErr := os.Stat(filepath.Join(root, "huge copy.md")); !os.IsNotExist(statErr) {
		t.Fatal("the refused duplicate left a copy behind")
	}
}

func writeSized(t *testing.T, path string, size int) {
	t.Helper()
	body := strings.Repeat("a", size)
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatalf("write %s: %v", filepath.Base(path), err)
	}
}
