//go:build darwin

package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestFinderLabelHandleStaysWithOriginalEntryAcrossRootReplacement(t *testing.T) {
	parent := resolvedTempDir(t)
	root := filepath.Join(parent, "notes")
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("original\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, path)
	result, err := service.SetFinderLabel(path, identity, 2)
	if err != nil || !result.Applied || result.Warning != "" ||
		len(result.Workspace.Tree) != 1 || result.Workspace.Tree[0].Label != 2 {
		t.Fatalf("stable label outcome: %#v %v", result, err)
	}
	resolved, expected, err := service.inspectStableEntry(path)
	if err != nil {
		t.Fatal(err)
	}
	file, closeEntry, err := openStableFinderEntry(service, resolved, expected)
	if err != nil {
		t.Fatal(err)
	}
	defer closeEntry()
	moved := filepath.Join(parent, "notes-moved")
	if err = os.Rename(root, moved); err != nil {
		t.Fatal(err)
	}
	if err = os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	replacement := filepath.Join(root, "note.md")
	if err = os.WriteFile(replacement, []byte("replacement\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err = writeFinderLabelHandle(file, 4); err != nil {
		t.Fatal(err)
	}
	if got := finderLabel(filepath.Join(moved, "note.md")); got != 4 {
		t.Fatalf("original label = %d, want 4", got)
	}
	if got := finderLabel(replacement); got != 0 {
		t.Fatalf("replacement label changed to %d", got)
	}
}

func TestFinderLabelRefusesSamePathReplacementIdentity(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("old\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	expected := currentIdentity(t, service, path)
	if err := os.Rename(path, filepath.Join(root, "old.md")); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("replacement\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := service.SetFinderLabel(path, expected, 5); !errors.Is(err, ErrEntryUnverified) {
		t.Fatalf("replacement received Finder label: %v", err)
	}
	if label := finderLabel(path); label != 0 {
		t.Fatalf("replacement label changed to %d", label)
	}
}
