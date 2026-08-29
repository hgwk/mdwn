package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestStableScanOmitsFileAndDirectorySymlinks(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("covered by the Windows reparse-point test")
	}
	root := resolvedTempDir(t)
	realDirectory := filepath.Join(root, "real")
	if err := os.Mkdir(realDirectory, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "real.md"), []byte("real\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(realDirectory, filepath.Join(root, "linked-dir")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(root, "real.md"), filepath.Join(root, "linked.md")); err != nil {
		t.Fatal(err)
	}
	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshot.Tree) != 2 || snapshot.Tree[0].Name != "real" || snapshot.Tree[1].Name != "real.md" {
		t.Fatalf("stable scan exposed a symlink: %#v", snapshot.Tree)
	}
}

func TestStableScanRetriesAChangedAttemptWithFreshRootHandle(t *testing.T) {
	root := resolvedTempDir(t)
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	info, err := directory.file.Stat()
	if err != nil {
		t.Fatal(err)
	}
	identity, identityErr := inspectOpenFile(directory.file, true)
	if identityErr != nil {
		t.Fatal(identityErr)
	}
	attempts := 0
	tree, err := scanStableWorkspaceWith(
		root, root, info, identity.identity, directory,
		func(string, string, *saveDirectory) ([]Entry, error) {
			attempts++
			if attempts < 3 {
				return nil, errScanChanged
			}
			return []Entry{{Name: "stable.md"}}, nil
		},
	)
	if err != nil || attempts != 3 || len(tree) != 1 || tree[0].Name != "stable.md" {
		t.Fatalf("retry result tree=%#v attempts=%d err=%v", tree, attempts, err)
	}

	attempts = 0
	_, err = scanStableWorkspaceWith(
		root, root, info, identity.identity, directory,
		func(string, string, *saveDirectory) ([]Entry, error) {
			attempts++
			return nil, errScanChanged
		},
	)
	if !errors.Is(err, errScanChanged) || attempts != 3 {
		t.Fatalf("persistent churn attempts=%d err=%v", attempts, err)
	}
	// What the reader is handed when it gives up. A notes folder in iCloud Drive
	// or Dropbox does change underneath a scan: hammered with creates and
	// removes, between one in ten and one in three opens ended here. It said
	// "workspace changed repeatedly while refreshing: workspace changed while it
	// was being scanned" - the same fact twice, in the app's engine voice, naming
	// no folder, and saying "refreshing" even when the reader was opening one.
	message := err.Error()
	if !strings.Contains(message, `"`+filepath.Base(root)+`"`) {
		t.Fatalf("does not name the folder: %q", message)
	}
	if strings.Contains(message, "refreshing") {
		t.Fatalf("says refreshing about an operation it cannot know: %q", message)
	}
	if strings.Count(message, "chang") > 1 {
		t.Fatalf("says the same thing twice: %q", message)
	}
	if !strings.Contains(message, "again") {
		t.Fatalf("does not say it is worth another try: %q", message)
	}
}
