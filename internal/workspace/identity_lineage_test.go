package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTreeIdentityRemainsSafeAcrossAtomicSaveReplacement(t *testing.T) {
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
	treeIdentity := snapshot.Tree[0].Identity
	document, err := service.Read(path)
	if err != nil || document.Identity != treeIdentity {
		t.Fatalf("read/tree identity mismatch: %#v %v", document, err)
	}
	saved, err := service.Save(path, "after\n", document.Version, document.Identity)
	if err != nil {
		t.Fatal(err)
	}
	if saved.Identity == "" || saved.Identity == treeIdentity {
		t.Fatalf("atomic save did not report replacement identity: %#v", saved)
	}
	result, err := service.Rename(path, "renamed.md", treeIdentity)
	if err != nil || !result.Applied {
		t.Fatalf("safe pre-save tree identity was rejected: %#v %v", result, err)
	}
}

func TestSavedIdentityLineageRejectsAnExternalReplacement(t *testing.T) {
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
	if _, err = service.Save(path, "after\n", document.Version, document.Identity); err != nil {
		t.Fatal(err)
	}
	if err = os.Rename(path, filepath.Join(root, "saved.md")); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, []byte("replacement\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	_, err = service.Rename(path, "renamed.md", snapshot.Tree[0].Identity)
	if !errors.Is(err, ErrEntryUnverified) {
		t.Fatalf("external replacement inherited save lineage: %v", err)
	}
}

func TestSaveBetweenTrashInspectionAndConfirmationUsesIdentityLineage(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("one\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	service.trashRoot = t.TempDir()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	document, _ := service.Read(path)
	firstSave, err := service.Save(path, "two\n", document.Version, document.Identity)
	if err != nil {
		t.Fatal(err)
	}
	confirmationIdentity, err := service.InspectEntry(path, snapshot.Tree[0].Identity)
	if err != nil || confirmationIdentity != firstSave.Identity {
		t.Fatalf("inspection did not advance lineage: %q %#v %v", confirmationIdentity, firstSave, err)
	}
	if _, err = service.Save(path, "three\n", firstSave.Version, firstSave.Identity); err != nil {
		t.Fatal(err)
	}
	result, err := service.Trash(path, confirmationIdentity)
	if err != nil || !result.Applied {
		t.Fatalf("save during confirmation blocked Trash: %#v %v", result, err)
	}
}

func TestTrashLineageRejectsExternalReplacementAfterInspection(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("one\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	service.trashRoot = t.TempDir()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	document, _ := service.Read(path)
	if _, err = service.Save(path, "two\n", document.Version, document.Identity); err != nil {
		t.Fatal(err)
	}
	confirmationIdentity, err := service.InspectEntry(path, snapshot.Tree[0].Identity)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Rename(path, filepath.Join(root, "saved.md")); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, []byte("replacement\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err = service.Trash(path, confirmationIdentity); !errors.Is(err, ErrEntryUnverified) &&
		(err == nil || !strings.Contains(err.Error(), "changed")) {
		t.Fatalf("external replacement reached Trash: %v", err)
	}
}

func TestRestoreDoesNotCarryAStaleTreeIdentity(t *testing.T) {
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
	if err = os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if _, err = service.Save(path, "restored\n", "", ""); err != nil {
		t.Fatal(err)
	}
	if _, err = service.Rename(path, "renamed.md", snapshot.Tree[0].Identity); !errors.Is(err, ErrEntryUnverified) {
		t.Fatalf("restored document trusted stale tree identity: %v", err)
	}
}

func TestKeepMineDoesNotCarryAStaleTreeIdentity(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("mine\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Rename(path, filepath.Join(root, "original.md")); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, []byte("theirs\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	disk, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = service.Save(path, "mine\n", disk.Version, disk.Identity); err != nil {
		t.Fatal(err)
	}
	if _, err = service.Rename(path, "renamed.md", snapshot.Tree[0].Identity); !errors.Is(err, ErrEntryUnverified) {
		t.Fatalf("Keep Mine trusted stale tree identity: %v", err)
	}
}
