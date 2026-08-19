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

func TestSaveDetectsExternalChange(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("first"), 0o644); err != nil {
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
	if err := os.WriteFile(path, []byte("external"), 0o644); err != nil {
		t.Fatal(err)
	}
	_, err = service.Save(path, "local", document.Version)
	if !errors.Is(err, ErrConflict) {
		t.Fatalf("expected conflict, got %v", err)
	}
}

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
	duplicate, err := service.Duplicate(path)
	if err != nil {
		t.Fatal(err)
	}
	if duplicate.Name != "note copy 2.md" || duplicate.Content != "content" {
		t.Fatalf("unexpected duplicate: %#v", duplicate)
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
	result, err := service.Rename(oldFolder, "archive")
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
	if _, err := service.Rename(first, "second.md"); err == nil {
		t.Fatal("expected existing destination to be rejected")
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

func mustWrite(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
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

func TestCreateAddsMarkdownExtensionToDottedNames(t *testing.T) {
	root := t.TempDir()
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	document, err := service.Create(root, "2026-08-19.notes")
	if err != nil {
		t.Fatalf("a dot in the name is not an extension: %v", err)
	}
	if document.Name != "2026-08-19.notes.md" {
		t.Fatalf("unexpected name: %q", document.Name)
	}
}

func TestCreateRefusesNamesTheTreeWouldHide(t *testing.T) {
	root := t.TempDir()
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	if _, err := service.Create(root, ".notes.md"); err == nil {
		t.Fatal("a dot-leading name is created but never shown in the tree")
	}
}

func TestCreateReportsAnExistingDocumentPlainly(t *testing.T) {
	root := t.TempDir()
	mustWrite(t, filepath.Join(root, "note.md"), "# Note\n")
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	_, err := service.Create(root, "note.md")
	if err == nil {
		t.Fatal("expected a refusal")
	}
	if err.Error() != `"note.md" already exists` {
		t.Fatalf("the reader should not see a raw filesystem error, got: %v", err)
	}
}

func TestSaveReportsAVanishedFileDistinctly(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	mustWrite(t, path, "# Note\n")
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}

	_, err = service.Save(path, "edited in memory", document.Version)

	if !errors.Is(err, ErrMissing) {
		t.Fatalf("a deleted file should be recoverable, not a raw error: %v", err)
	}
}

func TestSaveWithoutAnExpectedVersionRestoresADeletedFile(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	mustWrite(t, path, "# Note\n")
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}

	if _, err := service.Save(path, "edited in memory", ""); err != nil {
		t.Fatalf("the buffer is the only surviving copy: %v", err)
	}

	after, err := os.ReadFile(path)
	if err != nil || string(after) != "edited in memory" {
		t.Fatalf("file not restored: %v %q", err, string(after))
	}
}

func TestSaveRefusesAReadOnlyDocument(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	mustWrite(t, path, "# Note\n")
	if err := os.Chmod(path, 0o444); err != nil {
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

	_, err = service.Save(path, "overwritten", document.Version)

	if !errors.Is(err, ErrReadOnly) {
		t.Fatalf("a read-only document should not be silently replaced: %v", err)
	}
	after, readErr := os.ReadFile(path)
	if readErr != nil || string(after) != "# Note\n" {
		t.Fatalf("contents changed: %v %q", readErr, string(after))
	}
}

func TestSaveDoesNotLeakTemporaryPathsIntoErrors(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	mustWrite(t, path, "# Note\n")
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(root, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(root, 0o755) })

	_, err := service.Save(path, "overwritten", "")

	if err == nil {
		t.Fatal("expected a refusal")
	}
	if strings.Contains(err.Error(), ".mdwn-save-") {
		t.Fatalf("the reader should never see the temporary file: %v", err)
	}
	if err.Error() != `"note.md" cannot be written here` {
		t.Fatalf("unexpected message: %v", err)
	}
}
