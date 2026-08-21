//go:build windows

package workspace

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"golang.org/x/sys/windows"
)

func TestWindowsScanOnlyTreatsLockErrorsAsTransientIdentityFailures(t *testing.T) {
	if !isTransientIdentityError(windows.ERROR_SHARING_VIOLATION) ||
		!isTransientIdentityError(windows.ERROR_LOCK_VIOLATION) {
		t.Fatal("locked Markdown would disappear from the tree")
	}
	if isTransientIdentityError(windows.ERROR_INVALID_REPARSE_DATA) {
		t.Fatal("reparse failure was treated as a visible regular entry")
	}
}

func TestWindowsStableRootHandleBlocksReplacement(t *testing.T) {
	parent := resolvedTempDir(t)
	root := filepath.Join(parent, "notes")
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	moved := filepath.Join(parent, "notes-moved")
	if err = os.Rename(root, moved); err == nil {
		directory.Close()
		t.Fatal("root was renamed while stable handle denied delete sharing")
	}
	if err = directory.Close(); err != nil {
		t.Fatal(err)
	}
	if err = os.Rename(root, moved); err != nil {
		t.Fatalf("root remained locked after stable handle closed: %v", err)
	}
}

func TestWindowsStableScanOmitsDirectoryJunction(t *testing.T) {
	root := resolvedTempDir(t)
	directory := filepath.Join(root, "real")
	if err := os.Mkdir(directory, 0o755); err != nil {
		t.Fatal(err)
	}
	junction := filepath.Join(root, "junction")
	if err := exec.Command("cmd.exe", "/c", "mklink", "/J", junction, directory).Run(); err != nil {
		t.Skipf("junction creation unavailable: %v", err)
	}
	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshot.Tree) != 1 || snapshot.Tree[0].Name != "real" {
		t.Fatalf("stable scan exposed a junction: %#v", snapshot.Tree)
	}
}

func TestWindowsStableScanOmitsFileAndDirectoryReparsePoints(t *testing.T) {
	root := resolvedTempDir(t)
	directory := filepath.Join(root, "real")
	if err := os.Mkdir(directory, 0o755); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(root, "real.md")
	if err := os.WriteFile(file, []byte("real\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(directory, filepath.Join(root, "linked-dir")); err != nil {
		t.Skipf("directory symlink unavailable: %v", err)
	}
	if err := os.Symlink(file, filepath.Join(root, "linked.md")); err != nil {
		t.Skipf("file symlink unavailable: %v", err)
	}
	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshot.Tree) != 2 || snapshot.Tree[0].Name != "real" || snapshot.Tree[1].Name != "real.md" {
		t.Fatalf("stable scan exposed a reparse point: %#v", snapshot.Tree)
	}
}
