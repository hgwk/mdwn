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

// The writable open, which the two above leave out. openFile builds its flags
// twice - O_RDONLY for reading and O_RDWR when the caller wants to write - and
// only the first was covered: dropping O_NOFOLLOW from the read flags fails the
// test above, dropping it from the write flags failed nothing. Found by removing
// each flag in turn and running the suite.
//
// This is the open documentIsReadOnly uses to ask whether writing is actually
// permitted, on every platform but Windows, so it is the one place here where
// O_NOFOLLOW is the only thing that can refuse a link. The exclusive create
// above is refused by O_EXCL before O_NOFOLLOW is consulted at all, which is
// why that test keeps passing without it.
//
// The walk in resolveWithinRoot already refuses a symbolic link at the final
// component, so this is the backstop for a link that appears between that check
// and this open.
func TestStableDirectoryWritableOpenDoesNotFollowSymlink(t *testing.T) {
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

	if file, err := directory.openFile("link.md", true); err == nil {
		file.Close()
		t.Fatal("opened a final symbolic link for writing")
	}

	content, err := os.ReadFile(outside)
	if err != nil || string(content) != "outside" {
		t.Fatalf("outside file changed: %v %q", err, content)
	}
}

