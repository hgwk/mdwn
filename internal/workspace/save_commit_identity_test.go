package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestSaveDoesNotTrustAReplacementAfterCommit(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("before\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	document, _ := service.Read(path)
	service.afterSaveCommit = func() {
		if renameErr := os.Rename(path, filepath.Join(root, "committed.md")); renameErr != nil {
			t.Error(renameErr)
			return
		}
		if writeErr := os.WriteFile(path, []byte("replacement\n"), 0o644); writeErr != nil {
			t.Error(writeErr)
		}
	}
	_, err = service.Save(path, "mine\n", document.Version, document.Identity)
	if !errors.Is(err, ErrConflict) {
		t.Fatalf("post-commit replacement was trusted: %v", err)
	}
	service.afterSaveCommit = nil
	if _, err = service.Rename(path, "renamed.md", snapshot.Tree[0].Identity); !errors.Is(err, ErrEntryUnverified) {
		t.Fatalf("replacement inherited trusted lineage: %v", err)
	}
}

func TestSaveRechecksCommittedContentBeforeTrustingIdentity(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("before\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	document, _ := service.Read(path)
	service.afterSaveCommit = func() {
		if writeErr := os.WriteFile(path, []byte("external edit\n"), 0o644); writeErr != nil {
			t.Error(writeErr)
		}
	}
	_, err := service.Save(path, "mine\n", document.Version, document.Identity)
	if !errors.Is(err, ErrConflict) {
		t.Fatalf("post-commit content edit was trusted: %v", err)
	}
	content, readErr := os.ReadFile(path)
	if readErr != nil || string(content) != "external edit\n" {
		t.Fatalf("external edit changed: %q %v", content, readErr)
	}
}
