package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestInspectEntryIdentitySurvivesAnInPlaceEdit(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("before"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	before, err := service.InspectEntry(path, snapshot.Tree[0].Identity)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, []byte("after"), 0o644); err != nil {
		t.Fatal(err)
	}
	after, err := service.InspectEntry(path, before)
	if err != nil {
		t.Fatal(err)
	}
	if before == "" || before != after {
		t.Fatalf("in-place edit changed the entry identity: %q -> %q", before, after)
	}
}

func TestTrashRejectsAnEmptyExpectedIdentity(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("keep"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	service.trashRoot = t.TempDir()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	_, err := service.Trash(path, "")
	if err == nil || !strings.Contains(err.Error(), "was not verified") {
		t.Fatalf("empty identity was not refused plainly: %v", err)
	}
	assertFileContent(t, path, "keep")
}

func TestTrashRejectsAReplacementMadeWhileConfirmationIsOpen(t *testing.T) {
	root := resolvedTempDir(t)
	trash := t.TempDir()
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("original"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	service.trashRoot = trash
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	identity, err := service.InspectEntry(path, snapshot.Tree[0].Identity)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Rename(path, filepath.Join(root, "original.md")); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, []byte("replacement"), 0o644); err != nil {
		t.Fatal(err)
	}
	_, err = service.Trash(path, identity)
	if err == nil || !strings.Contains(err.Error(), "changed while Trash confirmation was open") {
		t.Fatalf("replacement was not refused plainly: %v", err)
	}
	if strings.Contains(err.Error(), root) {
		t.Fatalf("replacement refusal leaked the workspace path: %v", err)
	}
	assertFileContent(t, path, "replacement")
	items, readErr := os.ReadDir(trash)
	if readErr != nil || len(items) != 0 {
		t.Fatalf("replacement reached Trash: %v %#v", readErr, items)
	}
}

func TestInspectAndTrashFolderIdentity(t *testing.T) {
	root := resolvedTempDir(t)
	trash := t.TempDir()
	folder := filepath.Join(root, "drafts")
	if err := os.Mkdir(folder, 0o755); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	service.trashRoot = trash
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	identity, err := service.InspectEntry(folder, snapshot.Tree[0].Identity)
	if err != nil || identity == "" {
		t.Fatalf("folder identity was not captured: %v %q", err, identity)
	}
	result, err := service.Trash(folder, identity)
	if err != nil {
		t.Fatal(err)
	}
	if !result.IsDir || !result.Applied || result.Warning != "" {
		t.Fatal("trashed folder was reported as a file")
	}
	if info, err := os.Stat(filepath.Join(trash, "drafts")); err != nil || !info.IsDir() {
		t.Fatalf("folder was not recoverable in Trash: %v", err)
	}
}

func TestUnavailableIdentityDoesNotBlockOrdinaryRead(t *testing.T) {
	inspected, err := optionalIdentity(inspectedEntry{identity: "discarded"}, errStableEntryIdentityUnavailable)
	if err != nil || inspected.identity != "" {
		t.Fatalf("unsupported identity was not normalized: %#v %v", inspected, err)
	}
	cause := os.ErrPermission
	if _, err = optionalIdentity(inspectedEntry{}, cause); err != cause {
		t.Fatalf("real identity failure was suppressed: %v", err)
	}
}

// The tests above ask InspectEntry with the identity it expects and check what
// comes back. Nothing asked it with a stale one, so removing its identity check
// failed nothing - found by disabling each of the eleven call sites in turn.
//
// This is what the app calls before it opens "Move X to Trash?", to be sure the
// entry it is about to name is still the one the reader picked. Trash verifies
// again and that half is well covered, so what an unverified inspection costs is
// a prompt naming an entry that is already gone, and a refusal after the reader
// has answered it.
func TestInspectEntryRefusesAnIdentityFromABeforeItWasReplaced(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("original\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	stale := snapshot.Tree[0].Identity
	if err = os.Rename(path, filepath.Join(root, "moved.md")); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, []byte("a different file at the same name\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	identity, err := service.InspectEntry(path, stale)

	if !errors.Is(err, ErrEntryUnverified) {
		t.Fatalf("inspection accepted an identity belonging to a file that is gone: %q, %v", identity, err)
	}
}

