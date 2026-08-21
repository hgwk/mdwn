//go:build darwin

package workspace

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/sys/unix"
)

func TestSavePreservesExtendedAttributesAndFinderLabel(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	mustWrite(t, path, "before")
	const attribute = "com.mdwn.test"
	if err := unix.Setxattr(path, attribute, []byte("kept"), 0); err != nil {
		t.Fatal(err)
	}
	if err := writeFinderLabel(path, 4); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = writeFinderLabel(path, 0) })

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

	size, err := unix.Getxattr(path, attribute, nil)
	if err != nil {
		t.Fatal(err)
	}
	value := make([]byte, size)
	if _, err = unix.Getxattr(path, attribute, value); err != nil {
		t.Fatal(err)
	}
	if string(value) != "kept" {
		t.Fatalf("extended attribute changed: %q", value)
	}
	if label := finderLabel(path); label != 4 {
		t.Fatalf("Finder label changed during save: %d", label)
	}
	if content, err := os.ReadFile(path); err != nil || string(content) != "after" {
		t.Fatalf("content was not saved: %v %q", err, content)
	}
}

func TestSavePreservesAccessControlList(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "acl.md")
	mustWrite(t, path, "before")
	if output, err := exec.Command("chmod", "+a", "everyone allow read", path).CombinedOutput(); err != nil {
		t.Fatalf("add ACL: %v: %s", err, output)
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
	output, err := exec.Command("ls", "-le", path).CombinedOutput()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(output), "everyone allow read") {
		t.Fatalf("ACL was lost during save:\n%s", output)
	}
}
