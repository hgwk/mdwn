package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestCreateFolderAppearsInWorkspace(t *testing.T) {
	root := t.TempDir()
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	snapshot, err := service.CreateFolder(root, "drafts")
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshot.Tree) != 1 || !snapshot.Tree[0].IsDir || snapshot.Tree[0].Name != "drafts" {
		t.Fatalf("new folder missing from tree: %#v", snapshot.Tree)
	}
}

func TestMoveFileIntoFolder(t *testing.T) {
	root := t.TempDir()
	file := filepath.Join(root, "note.md")
	folder := filepath.Join(root, "archive")
	if err := os.WriteFile(file, []byte("note"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(folder, 0o755); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	result, err := service.Move(file, folder)
	if err != nil {
		t.Fatal(err)
	}
	if result.NewPath != filepath.Join(folder, "note.md") {
		t.Fatalf("unexpected destination: %s", result.NewPath)
	}
}

func TestMoveRejectsFolderDescendant(t *testing.T) {
	root := t.TempDir()
	parent := filepath.Join(root, "parent")
	child := filepath.Join(parent, "child")
	if err := os.MkdirAll(child, 0o755); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Move(parent, child); err == nil {
		t.Fatal("expected descendant move to fail")
	}
}

func TestTrashMovesEntryToRecoverableLocation(t *testing.T) {
	root := t.TempDir()
	trash := t.TempDir()
	file := filepath.Join(root, "note.md")
	if err := os.WriteFile(file, []byte("note"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	service.trashRoot = trash
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	result, err := service.Trash(file)
	if err != nil {
		t.Fatal(err)
	}
	if result.Path != file {
		t.Fatalf("unexpected trashed path: %s", result.Path)
	}
	if _, err := os.Stat(filepath.Join(trash, "note.md")); err != nil {
		t.Fatalf("file was not recoverable in trash: %v", err)
	}
}
