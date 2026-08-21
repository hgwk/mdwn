//go:build darwin

package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestDarwinCaseOnlyRenameOnCaseInsensitiveVolume(t *testing.T) {
	root := resolvedTempDir(t)
	source := filepath.Join(root, "note.md")
	if err := os.WriteFile(source, []byte("note\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, "Note.md")); err != nil {
		t.Skip("temporary volume is case-sensitive")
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
