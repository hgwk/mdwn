//go:build windows

package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestWindowsHandleRenameSupportsOneCharacterTarget(t *testing.T) {
	root := resolvedTempDir(t)
	source := filepath.Join(root, "a.md")
	if err := os.WriteFile(source, []byte("a\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, source)
	result, err := service.Rename(source, "b.md", identity)
	if err != nil {
		t.Fatal(err)
	}
	if result.NewPath != filepath.Join(root, "b.md") {
		t.Fatalf("renamed to %q", result.NewPath)
	}
}

func TestWindowsHandleRenameUpdatesOnlyFilenameCase(t *testing.T) {
	root := resolvedTempDir(t)
	source := filepath.Join(root, "note.md")
	if err := os.WriteFile(source, []byte("note\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, source)
	result, err := service.Rename(source, "Note.md", identity)
	if err != nil || !result.Applied {
		t.Fatalf("case-only rename failed: %#v %v", result, err)
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 || entries[0].Name() != "Note.md" {
		t.Fatalf("case was not updated: %v", entries)
	}
}
