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

// An identity nobody could read is not a match for anything.
//
// This is the line behind a promise the app makes in its own voice. When the
// copy on disk cannot be identified, the banner says "The current file could not
// be verified, so MDWN will not overwrite it", and this comparison is what makes
// that true: the save asks whether the file it is about to replace is the one it
// read, and an empty answer on either side has to be no. Treating it as a match
// would write over a file whose identity is exactly what could not be
// established.
//
// The setup is the point rather than decoration, and it took three tries to get
// right. Without a recorded lineage every case here is refused by the lookup
// finding nothing, so the test stays green whatever the empty check does.
// Recording one with a previous identity is no better: the set an empty
// expectation could slip into is only reachable when there was nothing before,
// which is how a first save records it. Only then is the empty check the thing
// answering, which is the arrangement a real save is in.
func TestAnUnreadableIdentityMatchesNothing(t *testing.T) {
	service := NewService()
	const path = "/w/note.md"
	// Recorded the way a first save records it, with nothing before it. That is
	// the arrangement where an empty identity could get into the accepted set.
	service.recordIdentityChange(path, "", "on-disk")

	for _, pair := range []struct {
		what              string
		expected, current string
	}{
		{"neither side known", "", ""},
		{"nothing was expected", "", "on-disk"},
		{"the file on disk could not be identified", "on-disk", ""},
	} {
		if service.expectedIdentityMatches(path, pair.expected, pair.current) {
			t.Errorf("%s: reported a match", pair.what)
		}
	}

	// And the lineage still does its own job around them.
	if !service.expectedIdentityMatches(path, "on-disk", "on-disk") {
		t.Fatal("two identities that are the same were not a match")
	}
	if service.expectedIdentityMatches(path, "someone else's", "on-disk") {
		t.Fatal("an identity outside the lineage was a match")
	}
}
