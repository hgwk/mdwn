package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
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
