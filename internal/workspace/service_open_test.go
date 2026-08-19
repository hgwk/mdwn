package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestOpenReadAndSave(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("# Before\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	service := NewService()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshot.Tree) != 1 || snapshot.Tree[0].Name != "note.md" {
		t.Fatalf("unexpected tree: %#v", snapshot.Tree)
	}

	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	saved, err := service.Save(path, "# After\n", document.Version)
	if err != nil {
		t.Fatal(err)
	}
	if saved.Content != "# After\n" || saved.Version == document.Version {
		t.Fatalf("unexpected saved document: %#v", saved)
	}
}

func TestOpenFileUsesContainingFolderAsWorkspace(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "opened.md")
	if err := os.WriteFile(path, []byte("# Opened"), 0o644); err != nil {
		t.Fatal(err)
	}
	opened, err := NewService().OpenFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if opened.Workspace.Path != root || opened.Document.Path != path {
		t.Fatalf("unexpected opened file: %#v", opened)
	}
}

func TestOpenIncludesMarkdownInConventionallyNamedDirectories(t *testing.T) {
	root := t.TempDir()
	mustWrite(t, filepath.Join(root, "note.md"), "# Note\n")
	mustWrite(t, filepath.Join(root, "node_modules", "pkg", "README.md"), "# Dep\n")
	mustWrite(t, filepath.Join(root, "vendor", "lib", "README.md"), "# Vendored\n")

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshot.Tree) != 3 || snapshot.Tree[0].Name != "node_modules" || snapshot.Tree[1].Name != "vendor" || snapshot.Tree[2].Name != "note.md" {
		t.Fatalf("unexpected tree: %#v", snapshot.Tree)
	}
	if snapshot.Tree[0].Children[0].Children[0].Name != "README.md" || snapshot.Tree[1].Children[0].Children[0].Name != "README.md" {
		t.Fatalf("markdown inside named folders must stay visible: %#v", snapshot.Tree)
	}
}

func TestOpenKeepsUnreadableDirectoriesVisible(t *testing.T) {
	root := t.TempDir()
	mustWrite(t, filepath.Join(root, "note.md"), "# Note\n")
	locked := filepath.Join(root, "locked")
	mustWrite(t, filepath.Join(locked, "hidden.md"), "# Hidden\n")
	if err := os.Chmod(locked, 0o000); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(locked, 0o755) })

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatal(err)
	}

	var names []string
	for _, entry := range snapshot.Tree {
		names = append(names, entry.Name)
	}
	if len(names) != 2 || names[0] != "locked" {
		t.Fatalf("an unreadable directory should still be listed, got %v", names)
	}
}

// Forgetting the remembered workspace is right when the folder is gone, and
// wrong when a drive simply was not mounted yet, so the two must be
// distinguishable by the caller.
func TestOpenDistinguishesAMissingFolderFromAnUnreachableOne(t *testing.T) {
	root := resolvedTempDir(t)

	_, err := NewService().Open(filepath.Join(root, "never-existed"))
	if !errors.Is(err, ErrWorkspaceMissing) {
		t.Fatalf("a folder that is gone should be reported as missing: %v", err)
	}

	locked := filepath.Join(root, "locked")
	if err := os.Mkdir(locked, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(locked, "note.md"), []byte("# n\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(locked, 0o000); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(locked, 0o755) })

	_, err = NewService().Open(locked)
	if err == nil {
		t.Fatal("expected a refusal for an unreadable folder")
	}
	if errors.Is(err, ErrWorkspaceMissing) {
		t.Fatalf("an unreadable folder is not missing: %v", err)
	}
}

// A remembered path that points at a file will never become a workspace, so the
// caller has to be able to forget it instead of failing on every launch.
func TestOpenTreatsANonFolderAsSomethingToForget(t *testing.T) {
	root := resolvedTempDir(t)
	file := filepath.Join(root, "note.md")
	if err := os.WriteFile(file, []byte("# n\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	_, err := NewService().Open(file)

	if !errors.Is(err, ErrWorkspaceMissing) {
		t.Fatalf("a file is not a workspace and never will be: %v", err)
	}
	if strings.Contains(err.Error(), root) {
		t.Fatalf("leaks an absolute path: %v", err)
	}
}
