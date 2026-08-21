package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestRenameFolderReturnsUpdatedTree(t *testing.T) {
	root := t.TempDir()
	oldFolder := filepath.Join(root, "drafts")
	if err := os.Mkdir(oldFolder, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(oldFolder, "note.md"), []byte("note"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, oldFolder)
	result, err := service.Rename(oldFolder, "archive", identity)
	if err != nil {
		t.Fatal(err)
	}
	if result.NewPath != filepath.Join(root, "archive") || len(result.Workspace.Tree) != 1 || result.Workspace.Tree[0].Name != "archive" {
		t.Fatalf("unexpected rename result: %#v", result)
	}
}

func TestRenameDoesNotOverwrite(t *testing.T) {
	root := t.TempDir()
	first := filepath.Join(root, "first.md")
	if err := os.WriteFile(first, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "second.md"), nil, 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, first)
	if _, err := service.Rename(first, "second.md", identity); err == nil {
		t.Fatal("expected existing destination to be rejected")
	}
}
