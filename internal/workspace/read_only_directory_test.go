//go:build darwin || linux || windows

package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

// Checking save capability is part of Read, but Read must not perform a trial
// create/unlink or change the directory's entries or modification timestamp.
func TestReadDoesNotMutateDirectoryWhileCheckingSaveCapability(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("# note\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	before, err := os.Stat(root)
	if err != nil {
		t.Fatal(err)
	}

	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	if document.ReadOnly {
		t.Fatal("a writable document in a writable folder was called read-only")
	}
	after, err := os.Stat(root)
	if err != nil {
		t.Fatal(err)
	}
	if !after.ModTime().Equal(before.ModTime()) {
		t.Fatalf("reading changed directory mtime: %v -> %v", before.ModTime(), after.ModTime())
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
