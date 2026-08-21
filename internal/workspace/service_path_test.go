package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestRejectsOutsideWorkspace(t *testing.T) {
	service := NewService()
	if _, err := service.Open(t.TempDir()); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Read(filepath.Join(t.TempDir(), "outside.md")); err == nil {
		t.Fatal("expected path outside workspace to be rejected")
	}
}

func TestDuplicateUsesAvailableName(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("content"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "note copy.md"), nil, 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, path)
	duplicate, err := service.Duplicate(path, identity)
	if err != nil {
		t.Fatal(err)
	}
	if !duplicate.Applied || duplicate.Warning != "" || duplicate.Identity == "" {
		t.Fatalf("unexpected duplicate outcome: %#v", duplicate)
	}
	if duplicate.Document.Identity != duplicate.Identity {
		t.Fatalf("duplicate result identity mismatch: %#v", duplicate)
	}
	if duplicate.Document.Name != "note copy 2.md" || duplicate.Document.Content != "content" {
		t.Fatalf("unexpected duplicate: %#v", duplicate)
	}
}
