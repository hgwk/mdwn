//go:build darwin || linux

package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestStableDirectoryRefusesFinalSymlink(t *testing.T) {
	root := resolvedTempDir(t)
	outside := filepath.Join(t.TempDir(), "outside.md")
	if err := os.WriteFile(outside, []byte("outside"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(root, "link.md")); err != nil {
		t.Fatal(err)
	}
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	if file, err := directory.openFile("link.md", false); err == nil {
		file.Close()
		t.Fatal("opened a final symbolic link")
	}
}

func TestStableDirectoryExclusiveCreateDoesNotFollowSymlink(t *testing.T) {
	root := resolvedTempDir(t)
	outside := filepath.Join(t.TempDir(), "outside.md")
	if err := os.WriteFile(outside, []byte("outside"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(root, "copy.md")); err != nil {
		t.Fatal(err)
	}
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	if file, err := directory.createFile("copy.md", 0o644); err == nil {
		file.Close()
		t.Fatal("exclusive create replaced a symbolic link")
	}
	content, err := os.ReadFile(outside)
	if err != nil || string(content) != "outside" {
		t.Fatalf("outside file changed: %v %q", err, content)
	}
}
