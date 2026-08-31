//go:build darwin || linux

package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestStableRootHandleCannotScanAReplacementPath(t *testing.T) {
	parent := resolvedTempDir(t)
	root := filepath.Join(parent, "notes")
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "original.md"), []byte("original\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	moved := filepath.Join(parent, "notes-moved")
	if err = os.Rename(root, moved); err != nil {
		t.Fatal(err)
	}
	if err = os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(root, "intruder.md"), []byte("intruder\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	skipped := 0
	unreadable := 0
	irregular := 0
	tree, err := scanStableDirectory(root, ".", directory, &skipped, &unreadable, &irregular)
	if err != nil {
		t.Fatal(err)
	}
	if len(tree) != 1 || tree[0].Name != "original.md" {
		t.Fatalf("root handle scanned replacement path: %#v", tree)
	}
}

func TestStableParentMutationsStayWithTheOpenedWorkspace(t *testing.T) {
	parent := resolvedTempDir(t)
	root := filepath.Join(parent, "notes")
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "old.md"), []byte("old\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	directory, err := service.openWorkspaceDirectory(root)
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	expected, err := inspectEntryIdentity(directory, "old.md")
	if err != nil {
		t.Fatal(err)
	}
	moved := filepath.Join(parent, "notes-moved")
	if err = os.Rename(root, moved); err != nil {
		t.Fatal(err)
	}
	if err = os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}

	if _, err = createDirectoryAt(directory, "created", 0o755); err != nil {
		t.Fatal(err)
	}
	if err = renameEntryAt(directory, "old.md", directory, "new.md", expected, false); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{filepath.Join(moved, "created"), filepath.Join(moved, "new.md")} {
		if _, err = os.Stat(path); err != nil {
			t.Fatalf("mutation missed opened workspace at %q: %v", path, err)
		}
	}
	for _, path := range []string{filepath.Join(root, "created"), filepath.Join(root, "new.md")} {
		if _, err = os.Stat(path); !os.IsNotExist(err) {
			t.Fatalf("mutation reached replacement workspace at %q: %v", path, err)
		}
	}
}
