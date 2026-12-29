//go:build darwin

package workspace

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"testing"

	"golang.org/x/sys/unix"
)

// A save replaces the document, which its access list can forbid while allowing
// it to be written. Each save failed only at the exchange and left a hidden file
// that carried the same list, and so could not be removed either.
func TestADocumentThatMayNotBeReplacedIsReadOnlyAndLeavesNothingBehind(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("first\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if output, err := exec.Command("/bin/chmod", "+a", "everyone deny delete", path).CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, output)
	}
	t.Cleanup(func() { _ = exec.Command("/bin/chmod", "-R", "-N", root).Run() })
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	if !document.ReadOnly {
		t.Error("the document opened as one that can be saved")
	}
	if _, err := service.Save(path, "second\n", document.Version, document.Identity); !errors.Is(err, ErrReadOnly) {
		t.Errorf("save: %v, want %v", err, ErrReadOnly)
	}
	entries, err := os.ReadDir(root)
	if err != nil || len(entries) != 1 {
		t.Errorf("the folder holds %v, %v", entries, err)
	}
}

func TestASaveKeepsADocumentHiddenInFinder(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("first\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := unix.Chflags(path, unix.UF_HIDDEN); err != nil {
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
	if _, err := service.Save(path, "second\n", document.Version, document.Identity); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if info.Sys().(*syscall.Stat_t).Flags&unix.UF_HIDDEN == 0 {
		t.Error("the document came out of hiding")
	}
}
