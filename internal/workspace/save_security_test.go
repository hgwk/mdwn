package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestSavePreservesFileMode(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	mustWrite(t, path, "before")
	if err := os.Chmod(path, 0o640); err != nil {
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
	if _, err = service.Save(path, "after", document.Version, document.Identity); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0o640 {
		t.Fatalf("mode changed during save: %o", info.Mode().Perm())
	}
}

func TestVerifySaveSourceRejectsContentAndIdentityChanges(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	mustWrite(t, path, "before")
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	source, err := openSaveSource(directory, "note.md")
	if err != nil {
		t.Fatal(err)
	}
	defer source.file.Close()
	if err = os.WriteFile(path, []byte("changed"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err = validateDisplacedSource(directory, "note.md", source); !errors.Is(err, ErrConflict) {
		t.Fatalf("content change was not rejected: %v", err)
	}

	replacement := filepath.Join(root, "replacement.md")
	mustWrite(t, replacement, "before")
	if err = os.Rename(replacement, path); err != nil {
		t.Fatal(err)
	}
	if err = validateDisplacedSource(directory, "note.md", source); !errors.Is(err, ErrConflict) {
		t.Fatalf("inode replacement was not rejected: %v", err)
	}
}

func TestWorkspaceBoundaryRejectsSymlinkEscapes(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("symlink creation requires privileges on Windows")
	}
	root := t.TempDir()
	outside := t.TempDir()
	mustWrite(t, filepath.Join(outside, "outside.md"), "secret")
	if err := os.Symlink(outside, filepath.Join(root, "escape")); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Read(filepath.Join(root, "escape", "outside.md")); err == nil {
		t.Fatal("read followed a symlink outside the workspace")
	}
	if _, err := service.Create(filepath.Join(root, "escape"), "created"); err == nil {
		t.Fatal("create followed a symlink outside the workspace")
	}
	if _, err := os.Stat(filepath.Join(outside, "created.md")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("outside file was created: %v", err)
	}
}

func TestOpenCanonicalizesASymlinkedWorkspace(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("symlink creation requires privileges on Windows")
	}
	realRoot := t.TempDir()
	aliasParent := t.TempDir()
	alias := filepath.Join(aliasParent, "workspace")
	if err := os.Symlink(realRoot, alias); err != nil {
		t.Fatal(err)
	}
	snapshot, err := NewService().Open(alias)
	if err != nil {
		t.Fatal(err)
	}
	if snapshot.Path != alias {
		t.Fatalf("workspace should preserve the caller-visible path: %q", snapshot.Path)
	}
}

func TestCreateAcceptsOnlyVisibleNamesInsideTheWorkspace(t *testing.T) {
	root := t.TempDir()
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"", "   ", ".hidden", "../note", "nested/../../note", "nested/.hidden/note", "/note", "nested//note"} {
		if _, err := service.Create(root, name); err == nil {
			t.Fatalf("invalid filename %q was accepted", name)
		}
	}
	if left, err := os.ReadDir(root); err != nil || len(left) != 0 {
		t.Fatalf("a refused name left %v behind (%v)", left, err)
	}
	document, err := service.Create(root, "  release.notes  ")
	if err != nil {
		t.Fatal(err)
	}
	if document.Document.Name != "release.notes.md" {
		t.Fatalf("unexpected normalized name: %q", document.Document.Name)
	}
}
