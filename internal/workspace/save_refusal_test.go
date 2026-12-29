package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
)

func TestEverySaveErrorHidesCandidateNames(t *testing.T) {
	err := sanitizedSaveError(errors.New("sync /private/tmp/.mdwn-save-secret: no space left"), "/notes/readme.md")
	if strings.Contains(err.Error(), ".mdwn-save-") || err.Error() != `"readme.md" cannot be written here` {
		t.Fatalf("temporary path leaked: %v", err)
	}
}

// A full disk is the case this fallback was hiding. Measured on a 2 MB volume
// with 128 KB free: the save left the file on disk exactly as it was and cleaned
// up after itself, both right, and then said "note.md" cannot be written here -
// which sounds like permissions, and leaves the reader with nothing to act on.
// Duplicate, on the same volume and the same syscall, said "note copy.md" could
// not be written: no space left on device.
//
// The cause comes from the same bareCause the duplicate uses, so a syscall error
// arrives as a bare errno with the candidate path already stripped. Only when it
// unwraps to one: the case above carries its path in an ordinary error's text,
// where there is nothing to strip, and that one stays generic.
func TestASaveThatRanOutOfSpaceSaysSo(t *testing.T) {
	cause := &os.PathError{
		Op:   "write",
		Path: "/private/tmp/.mdwn-save-secret",
		Err:  syscall.ENOSPC,
	}

	err := sanitizedSaveError(cause, "/notes/readme.md")

	if strings.Contains(err.Error(), ".mdwn-save-") {
		t.Fatalf("temporary path leaked: %v", err)
	}
	if !strings.Contains(err.Error(), `"readme.md"`) {
		t.Fatalf("does not name the document: %v", err)
	}
	if !strings.Contains(err.Error(), syscall.ENOSPC.Error()) {
		t.Fatalf("does not say what went wrong: %v", err)
	}
}

// The banner can show a failure belonging to a document other than the one on
// screen, so every save refusal has to name its file - while still keeping
// MDWN's absolute paths to itself.
func TestSaveRefusalsNameTheirDocument(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	locked := filepath.Join(root, "locked.md")
	if err := os.WriteFile(locked, []byte("# a\n"), 0o444); err != nil {
		t.Fatal(err)
	}
	_, readOnlyErr := service.Save(locked, "x", "", "")

	clashing := filepath.Join(root, "clashing.md")
	if err := os.WriteFile(clashing, []byte("# a\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	opened, err := service.Read(clashing)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(clashing, []byte("# changed\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	_, conflictErr := service.Save(clashing, "x", opened.Version, opened.Identity)

	gone := filepath.Join(root, "gone.md")
	if err := os.WriteFile(gone, []byte("# a\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	vanishing, err := service.Read(gone)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(gone); err != nil {
		t.Fatal(err)
	}
	_, missingErr := service.Save(gone, "x", vanishing.Version, vanishing.Identity)

	for name, err := range map[string]error{"locked.md": readOnlyErr, "clashing.md": conflictErr, "gone.md": missingErr} {
		if err == nil {
			t.Errorf("%s: expected a refusal", name)
			continue
		}
		if !strings.Contains(err.Error(), name) {
			t.Errorf("%s: does not name the document: %v", name, err)
		}
		if strings.Contains(err.Error(), root) {
			t.Errorf("%s: leaks an absolute path: %v", name, err)
		}
	}
}

// Restoring a deleted document refuses when something has appeared at the path
// in the meantime, which is right - but the reader is told their document
// changed, when what happened is that a different file exists there now.
func TestRestoreRefusalSaysAFileExistsAgain(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("# recreated by something else\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	_, err := service.Save(path, "the buffer being restored", "", "")

	if !errors.Is(err, ErrConflict) {
		t.Fatalf("the frontend recognises this as a conflict: %v", err)
	}
	if !strings.Contains(err.Error(), "exists there again") {
		t.Fatalf("does not say what actually happened: %v", err)
	}
	if !strings.Contains(err.Error(), "note.md") {
		t.Fatalf("does not name the document: %v", err)
	}
}

// The rename the commit uses is not supported on every filesystem - RENAME_SWAP
// is APFS only, and an HFS+ volume answers ENOTSUP - and that arrives as a bare
// syscall.Errno rather than wrapped in a PathError. The first version of
// filesystemCause only unwrapped the wrappers, so the one failure a reader is
// most likely to meet on an external drive said nothing at all about why.
func TestASaveRefusedByTheFilesystemSaysWhat(t *testing.T) {
	err := sanitizedSaveError(syscall.ENOTSUP, "/notes/readme.md")

	if !strings.Contains(err.Error(), `"readme.md"`) {
		t.Fatalf("does not name the document: %v", err)
	}
	if !strings.Contains(err.Error(), syscall.ENOTSUP.Error()) {
		t.Fatalf("does not say what went wrong: %v", err)
	}
}

// An ordinary error is not a cause worth repeating: it has no errno to reduce to
// and may carry a path in its text, which is what the phrase alone protects.
func TestASaveRefusedForNoStatedReasonStaysPlain(t *testing.T) {
	err := sanitizedSaveError(errors.New("something went wrong in /private/tmp/.mdwn-save-secret"), "/notes/readme.md")

	if err.Error() != `"readme.md" cannot be written here` {
		t.Fatalf("got %q", err.Error())
	}
}
