package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func TestCreateFolderAppearsInWorkspace(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	result, err := service.CreateFolder(root, "drafts")
	if err != nil {
		t.Fatal(err)
	}
	if !result.Applied || result.Warning != "" || result.Identity == "" || len(result.Workspace.Tree) != 1 ||
		!result.Workspace.Tree[0].IsDir || result.Workspace.Tree[0].Name != "drafts" {
		t.Fatalf("new folder missing from result: %#v", result)
	}
	if result.Workspace.Tree[0].Identity != result.Identity {
		t.Fatalf("folder result/tree identity mismatch: %#v", result)
	}
}

func TestMoveFileIntoFolder(t *testing.T) {
	root := resolvedTempDir(t)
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
	fileIdentity := currentIdentity(t, service, file)
	folderIdentity := currentIdentity(t, service, folder)
	result, err := service.Move(file, folder, fileIdentity, folderIdentity)
	if err != nil {
		t.Fatal(err)
	}
	if result.NewPath != filepath.Join(folder, "note.md") {
		t.Fatalf("unexpected destination: %s", result.NewPath)
	}
}

func TestMoveRejectsFolderDescendant(t *testing.T) {
	root := resolvedTempDir(t)
	parent := filepath.Join(root, "parent")
	child := filepath.Join(parent, "child")
	if err := os.MkdirAll(child, 0o755); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	parentIdentity := currentIdentity(t, service, parent)
	childIdentity := currentIdentity(t, service, child)
	if _, err := service.Move(parent, child, parentIdentity, childIdentity); err == nil {
		t.Fatal("expected descendant move to fail")
	}
}

func TestConcurrentMovesNeverOverwriteDestination(t *testing.T) {
	root := resolvedTempDir(t)
	target := filepath.Join(root, "target")
	if err := os.Mkdir(target, 0o755); err != nil {
		t.Fatal(err)
	}

	sources := []string{
		filepath.Join(root, "one", "same.md"),
		filepath.Join(root, "two", "same.md"),
	}
	for index, source := range sources {
		if err := os.Mkdir(filepath.Dir(source), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(source, []byte{byte('1' + index)}, 0o644); err != nil {
			t.Fatal(err)
		}
	}

	start := make(chan struct{})
	errorsBySource := make([]error, len(sources))
	var group sync.WaitGroup
	for index, source := range sources {
		group.Add(1)
		go func() {
			defer group.Done()
			<-start
			errorsBySource[index] = renameNoReplace(source, filepath.Join(target, "same.md"))
		}()
	}
	close(start)
	group.Wait()

	successes := 0
	winner := -1
	for index, err := range errorsBySource {
		if err == nil {
			successes++
			winner = index
		}
	}
	if successes != 1 {
		t.Fatalf("expected exactly one move to succeed, got errors %v", errorsBySource)
	}
	destination, err := os.ReadFile(filepath.Join(target, "same.md"))
	if err != nil {
		t.Fatal(err)
	}
	if want := byte('1' + winner); len(destination) != 1 || destination[0] != want {
		t.Fatalf("destination was overwritten: got %q, want %q", destination, []byte{want})
	}
	loser := 1 - winner
	if _, err = os.Stat(sources[loser]); err != nil {
		t.Fatalf("losing source must remain recoverable: %v", err)
	}
}

func TestTrashMovesEntryToRecoverableLocation(t *testing.T) {
	root := resolvedTempDir(t)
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
	identity := currentIdentity(t, service, file)
	result, err := service.Trash(file, identity)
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

func TestConfiguredTrashCollisionUsesAnotherRecoverableName(t *testing.T) {
	root := resolvedTempDir(t)
	trash := t.TempDir()
	file := filepath.Join(root, "note.md")
	if err := os.WriteFile(file, []byte("new"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(trash, "note.md"), []byte("existing"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	service.trashRoot = trash
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, file)
	if _, err := service.Trash(file, identity); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]string{"note.md": "existing", "note 1.md": "new"} {
		content, err := os.ReadFile(filepath.Join(trash, name))
		if err != nil || string(content) != want {
			t.Fatalf("%s = %q, %v; want %q", name, content, err, want)
		}
	}
}

func TestConfiguredTrashReportsRecoverableSupport(t *testing.T) {
	service := NewService()
	service.trashRoot = t.TempDir()
	support := service.TrashSupport()
	if !support.Supported || !support.Recoverable || support.DisplayName != "Trash" {
		t.Fatalf("unexpected Trash support: %#v", support)
	}
}

func TestDiscardDuplicateRemovesPartialFile(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "partial.md")
	if err := os.WriteFile(path, []byte("partial"), 0o644); err != nil {
		t.Fatal(err)
	}
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	cause := errors.New("close failed")
	if err := discardDuplicate(directory, nil, filepath.Base(path), cause); !errors.Is(err, cause) {
		t.Fatalf("cleanup must preserve the original error: %v", err)
	}
	if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("partial duplicate still exists: %v", err)
	}
}

func resolvedTempDir(t *testing.T) string {
	t.Helper()
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return root
}
