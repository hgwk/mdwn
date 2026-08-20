package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Read's own rule is to report the read-only mark up front rather than letting
// the first save be the surprise. But saving writes a temporary file beside the
// document and renames it, so what it needs is a writable *directory* - and the
// check only asked whether the file could be opened for writing. A perfectly
// writable document in a folder that accepts no new entries therefore opened
// with no note at all, and one keystroke later reported "cannot be written
// here". Verified in the running app before this test was written.
func TestReadReportsADocumentInADirectoryThatTakesNoWrites(t *testing.T) {
	root := resolvedTempDir(t)
	frozen := filepath.Join(root, "frozen")
	if err := os.Mkdir(frozen, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(frozen, "note.md")
	if err := os.WriteFile(path, []byte("# note\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(frozen, 0o555); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(frozen, 0o755) })

	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	document, err := service.Read(path)
	if err != nil {
		t.Fatalf("the document is readable, so it must still open: %v", err)
	}
	if !document.ReadOnly {
		t.Fatal("opened without reporting that it cannot be saved")
	}

	// And the reason has to be the truth: a save really does fail here.
	if _, err := service.Save(path, "# note\nedited\n", document.Version); err == nil {
		t.Fatal("saved into a directory that takes no new entries")
	} else if !strings.Contains(err.Error(), "note.md") {
		t.Fatalf("refusal does not name the document: %v", err)
	}
}

// The probe must not leave anything behind, and must not touch the document.
func TestReadLeavesNoTraceWhileCheckingWhetherItCanBeSaved(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("# note\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	if document.ReadOnly {
		t.Fatal("a writable document in a writable folder was called read-only")
	}

	entries, err := os.ReadDir(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 || entries[0].Name() != "note.md" {
		names := make([]string, 0, len(entries))
		for _, entry := range entries {
			names = append(names, entry.Name())
		}
		t.Fatalf("the check left something behind: %v", names)
	}
	if data, readErr := os.ReadFile(path); readErr != nil || string(data) != "# note\n" {
		t.Fatalf("the check changed the document: %q %v", data, readErr)
	}
}
