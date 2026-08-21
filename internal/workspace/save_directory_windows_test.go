//go:build windows

package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"syscall"
	"testing"

	"golang.org/x/sys/windows"
)

func TestWindowsStableDirectoryRefusesFinalReparsePoint(t *testing.T) {
	root := resolvedTempDir(t)
	outside := filepath.Join(t.TempDir(), "outside.md")
	if err := os.WriteFile(outside, []byte("outside"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(root, "link.md")); err != nil {
		t.Skipf("symbolic links unavailable: %v", err)
	}
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	if file, err := directory.openFile("link.md", false); err == nil {
		file.Close()
		t.Fatal("opened a final reparse point")
	}
}

func TestWindowsReadReportsReadOnlyAttribute(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "locked.md")
	if err := os.WriteFile(path, []byte("locked"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := windows.SetFileAttributes(windows.StringToUTF16Ptr(path), windows.FILE_ATTRIBUTE_READONLY); err != nil {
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
	if !document.ReadOnly {
		t.Fatal("Windows read-only attribute was ignored")
	}
}

func TestWindowsSaveCopiesSecurityThroughTheCandidateHandle(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("before"), 0o644); err != nil {
		t.Fatal(err)
	}
	beforeFile, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	beforeSecurity, err := saveMetadataFingerprint(beforeFile)
	beforeFile.Close()
	if err != nil {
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
	if _, err = service.Save(path, "after", document.Version, document.Identity); err != nil {
		t.Fatal(err)
	}
	content, err := os.ReadFile(path)
	if err != nil || string(content) != "after" {
		t.Fatalf("unexpected saved content: %v %q", err, content)
	}
	afterFile, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	afterSecurity, err := saveMetadataFingerprint(afterFile)
	afterFile.Close()
	if err != nil {
		t.Fatal(err)
	}
	if beforeSecurity != afterSecurity {
		t.Fatal("the Windows security descriptor changed during save")
	}
}

func TestWindowsStableDirectoryPinsEveryPathComponent(t *testing.T) {
	base := resolvedTempDir(t)
	ancestor := filepath.Join(base, "ancestor")
	root := filepath.Join(ancestor, "workspace")
	inner := filepath.Join(root, "inner")
	if err := os.MkdirAll(inner, 0o755); err != nil {
		t.Fatal(err)
	}
	directory, err := openStableDirectory(root, "inner")
	if err != nil {
		t.Fatal(err)
	}
	moved := filepath.Join(base, "moved")
	if err = os.Rename(ancestor, moved); err == nil {
		directory.Close()
		t.Fatal("an ancestor outside the workspace moved while a descendant handle was pinned")
	}
	if err = directory.Close(); err != nil {
		t.Fatal(err)
	}
	if err = os.Rename(ancestor, moved); err != nil {
		t.Fatalf("the directory stayed pinned after close: %v", err)
	}
}

func TestWindowsOwnershipPermissionFailureIsBestEffort(t *testing.T) {
	if !tolerableWindowsOwnershipError(syscall.ERROR_ACCESS_DENIED) {
		t.Fatal("a shared file without WRITE_OWNER should remain saveable")
	}
	if tolerableWindowsOwnershipError(errors.New("disk failed")) {
		t.Fatal("an unrelated security-copy failure must still stop the save")
	}
}
