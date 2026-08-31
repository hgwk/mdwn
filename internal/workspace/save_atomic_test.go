package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestAtomicCommitRollsBackAChangeMadeAfterCandidateCreation(t *testing.T) {
	root := t.TempDir()
	mustWrite(t, filepath.Join(root, "note.md"), "before")
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	source, err := openSaveSource(directory, "note.md")
	if err != nil {
		t.Fatal(err)
	}
	defer source.file.Close()
	candidate, name, err := writeSaveCandidate(directory, "local", source)
	if err != nil {
		t.Fatal(err)
	}
	candidateInfo, err := candidate.Stat()
	if err != nil {
		t.Fatal(err)
	}
	candidate.Close()
	defer directory.remove(name)
	if err = os.WriteFile(filepath.Join(root, "note.md"), []byte("external"), 0o644); err != nil {
		t.Fatal(err)
	}
	err = commitExistingSave(directory, name, "note.md", candidateInfo, func(displaced string) error {
		return validateDisplacedSource(directory, displaced, source)
	})
	if !errors.Is(err, ErrConflict) {
		t.Fatalf("expected rollback conflict, got %v", err)
	}
	assertFileContent(t, filepath.Join(root, "note.md"), "external")
}

func TestAtomicCommitRechecksReadOnlyMode(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	mustWrite(t, path, "before")
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	source, err := openSaveSource(directory, "note.md")
	if err != nil {
		t.Fatal(err)
	}
	defer source.file.Close()
	candidate, name, err := writeSaveCandidate(directory, "local", source)
	if err != nil {
		t.Fatal(err)
	}
	candidateInfo, err := candidate.Stat()
	if err != nil {
		t.Fatal(err)
	}
	candidate.Close()
	defer directory.remove(name)
	if err = os.Chmod(path, 0o444); err != nil {
		t.Fatal(err)
	}
	err = commitExistingSave(directory, name, "note.md", candidateInfo, func(displaced string) error {
		return validateDisplacedSource(directory, displaced, source)
	})
	if !errors.Is(err, ErrReadOnly) {
		t.Fatalf("expected read-only rollback, got %v", err)
	}
	assertFileContent(t, path, "before")
}

func TestStableDirectoryDoesNotFollowAReplacementSymlink(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Windows uses reparse-point validation rather than descriptor-relative paths")
	}
	root := t.TempDir()
	original := filepath.Join(root, "docs")
	if err := os.Mkdir(original, 0o755); err != nil {
		t.Fatal(err)
	}
	directory, err := openStableDirectory(root, "docs")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	moved := filepath.Join(root, "moved")
	outside := t.TempDir()
	if err = os.Rename(original, moved); err != nil {
		t.Fatal(err)
	}
	if err = os.Symlink(outside, original); err != nil {
		t.Fatal(err)
	}
	file, err := directory.createFile("safe.md", 0o644)
	if err != nil {
		t.Fatal(err)
	}
	file.Close()
	if _, err = os.Stat(filepath.Join(moved, "safe.md")); err != nil {
		t.Fatalf("stable directory did not retain the original folder: %v", err)
	}
	if _, err = os.Stat(filepath.Join(outside, "safe.md")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("replacement symlink escaped the workspace: %v", err)
	}
}

func TestTreeAndOperationsConsistentlyRejectSymlinkDocuments(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("symlink creation requires privileges on Windows")
	}
	root := t.TempDir()
	target := filepath.Join(root, "target.md")
	mustWrite(t, target, "target")
	link := filepath.Join(root, "link.md")
	if err := os.Symlink(target, link); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshot.Tree) != 1 || snapshot.Tree[0].Name != "target.md" {
		t.Fatalf("symlink was exposed in the tree: %#v", snapshot.Tree)
	}
	if _, err = service.Read(link); err == nil || !strings.Contains(err.Error(), "symbolic links") {
		t.Fatalf("symlink read should be rejected plainly: %v", err)
	}
}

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

func TestRestoreDoesNotOverwriteARecreatedFile(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	mustWrite(t, path, "recreated elsewhere")
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Save(path, "buffer copy", "", ""); !errors.Is(err, ErrConflict) {
		t.Fatalf("compare-and-create should reject a recreated path: %v", err)
	}
	assertFileContent(t, path, "recreated elsewhere")
}

func assertFileContent(t *testing.T, path, expected string) {
	t.Helper()
	content, err := os.ReadFile(path)
	if err != nil || string(content) != expected {
		t.Fatalf("unexpected content: %v %q", err, content)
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

// A blocking lock turns one stuck program into a document MDWN can never save
// again: the pending save is reused for every later attempt, and everything
// that settles the buffer first waits on it.
func TestSaveGivesUpWhenAnotherProgramHoldsTheFile(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("# Note\n"), 0o644); err != nil {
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

	holder, err := os.OpenFile(path, os.O_RDWR, 0o644)
	if err != nil {
		t.Fatal(err)
	}
	defer holder.Close()
	if err := lockForSave(holder); err != nil {
		t.Fatal(err)
	}
	defer unlockForSave(holder)

	done := make(chan error, 1)
	go func() {
		_, saveErr := service.Save(path, "edited", document.Version, document.Identity)
		done <- saveErr
	}()

	select {
	case saveErr := <-done:
		if !errors.Is(saveErr, ErrLocked) {
			t.Fatalf("expected a refusal naming the holder, got: %v", saveErr)
		}
		if !strings.Contains(saveErr.Error(), "note.md") {
			t.Fatalf("does not name the document: %v", saveErr)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("the save never returned - a held lock stalls it forever")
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
