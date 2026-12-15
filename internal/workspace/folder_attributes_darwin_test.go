//go:build darwin && cgo

package workspace

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

// What one look at the folder says must be what inspecting each entry says,
// or a rescan would see every entry as replaced and the tree would lose its
// place: the identities are compared across scans and with what is open.
func TestFolderAttributesAgreeWithEachEntryInspectedAlone(t *testing.T) {
	root := resolvedTempDir(t)
	if err := os.Mkdir(filepath.Join(root, "notes"), 0o755); err != nil {
		t.Fatal(err)
	}
	// More entries than one call returns, so the read has to go round again.
	for index := range 400 {
		name := filepath.Join(root, fmt.Sprintf("a-much-longer-name-for-document-%03d.md", index))
		if err := os.WriteFile(name, nil, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	decomposed := filepath.Join(root, "한.md") // 한, decomposed
	if err := os.WriteFile(decomposed, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(root, "notes"), filepath.Join(root, "link")); err != nil {
		t.Fatal(err)
	}
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()

	found, err := readFolderAttributes(directory)
	if err != nil {
		t.Fatal(err)
	}
	names, err := os.ReadDir(root)
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range names {
		attributes, looked := found[item.Name()]
		if item.Name() == "link" {
			if looked {
				t.Fatal("a link was described rather than left for the scan to refuse")
			}
			continue
		}
		if !looked {
			t.Fatalf("%q was not described", item.Name())
		}
		alone, err := inspectEntryIdentity(directory, item.Name())
		if err != nil {
			t.Fatal(err)
		}
		if attributes.inspected != alone {
			t.Fatalf("%q: %+v from the folder, %+v alone", item.Name(), attributes.inspected, alone)
		}
	}
	if len(found) != len(names)-1 {
		t.Fatalf("described %d of %d entries", len(found), len(names)-1)
	}
}

func TestFolderAttributesCarryTheFinderLabel(t *testing.T) {
	root := resolvedTempDir(t)
	document := filepath.Join(root, "red.md")
	if err := os.WriteFile(document, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := writeFinderLabel(document, 6); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshot.Tree) != 1 || snapshot.Tree[0].Label != 6 {
		t.Fatalf("tree = %+v, want red.md labelled 6", snapshot.Tree)
	}
}
