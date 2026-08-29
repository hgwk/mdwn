package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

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
	_, err = service.Save(path, "local", document.Version, document.Identity)
	if !errors.Is(err, ErrConflict) {
		t.Fatalf("expected conflict, got %v", err)
	}
}

func TestSaveDetectsSameContentFileReplacement(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("same"), 0o644); err != nil {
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
	if err = os.Rename(path, filepath.Join(root, "original.md")); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, []byte("same"), 0o644); err != nil {
		t.Fatal(err)
	}
	_, err = service.Save(path, "local", document.Version, document.Identity)
	if !errors.Is(err, ErrConflict) {
		t.Fatalf("same-content replacement was overwritten: %v", err)
	}
	after, readErr := os.ReadFile(path)
	if readErr != nil || string(after) != "same" {
		t.Fatalf("replacement changed: %q %v", after, readErr)
	}
}

func TestExistingFileSaveFailsClosedWithoutIdentity(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("before"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	document, _ := service.Read(path)
	if _, err := service.Save(path, "after", document.Version, ""); !errors.Is(err, ErrConflict) {
		t.Fatalf("identity-free save was accepted: %v", err)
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

	_, err = service.Save(path, "edited in memory", document.Version, document.Identity)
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

	if _, err := service.Save(path, "edited in memory", "", ""); err != nil {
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

	_, err = service.Save(path, "overwritten", document.Version, document.Identity)
	if !errors.Is(err, ErrReadOnly) {
		t.Fatalf("a read-only document should not be silently replaced: %v", err)
	}
	after, readErr := os.ReadFile(path)
	if readErr != nil || string(after) != "# Note\n" {
		t.Fatalf("contents changed: %v %q", readErr, string(after))
	}
}

func TestSupportedReadOnlyReplacementStillRequiresIdentity(t *testing.T) {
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
	document, _ := service.Read(path)
	if _, err := service.Save(path, "overwritten", document.Version, ""); !errors.Is(err, ErrConflict) {
		t.Fatalf("identity-free supported save was not a conflict: %v", err)
	}
}

func TestSupportedReadOnlyReplacementIsAConflict(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	mustWrite(t, path, "same")
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	document, _ := service.Read(path)
	if err := os.Rename(path, filepath.Join(root, "original.md")); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("same"), 0o444); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Save(path, "mine", document.Version, document.Identity); !errors.Is(err, ErrConflict) {
		t.Fatalf("read-only replacement was not a conflict: %v", err)
	}
}

func TestUnavailableReadOnlyIdentityKeepsReadOnlyClassification(t *testing.T) {
	service := NewService()
	err := service.preflightSaveIdentity("note.md", "", &saveSource{readOnly: true})
	if !errors.Is(err, ErrReadOnly) {
		t.Fatalf("unavailable identity became a conflict: %v", err)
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
	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(root, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(root, 0o755) })

	_, err = service.Save(path, "overwritten", document.Version, document.Identity)
	if err == nil {
		t.Fatal("expected a refusal")
	}
	if strings.Contains(err.Error(), ".mdwn-save-") {
		t.Fatalf("the reader should never see the temporary file: %v", err)
	}
	// The errno is repeated because it says what a reader can act on and names
	// nothing; the wrapper around it, which carries the candidate's path, is not.
	if err.Error() != `"note.md" cannot be written here: permission denied` {
		t.Fatalf("unexpected message: %v", err)
	}
}

// A reader should learn a document cannot be saved before investing an hour of
// typing in it, not when the first save fails.
func TestReadReportsWhetherTheDocumentCanBeSaved(t *testing.T) {
	root := resolvedTempDir(t)
	writable := filepath.Join(root, "writable.md")
	locked := filepath.Join(root, "locked.md")
	if err := os.WriteFile(writable, []byte("# Writable\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(locked, []byte("# Locked\n"), 0o444); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	open, err := service.Read(writable)
	if err != nil {
		t.Fatal(err)
	}
	if open.ReadOnly {
		t.Error("a writable document was reported read-only")
	}

	shut, err := service.Read(locked)
	if err != nil {
		t.Fatal(err)
	}
	if !shut.ReadOnly {
		t.Error("a read-only document was reported writable")
	}
}
