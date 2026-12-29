package workspace

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

// The bulk read of a folder and the look at one entry say the same, and a
// rename changes neither the identity nor when the entry was made.
func TestCreatedStaysWithAnEntryThatMoves(t *testing.T) {
	if runtime.GOOS != "darwin" {
		t.Skip("the system does not say when an entry was made")
	}
	root := resolvedTempDir(t)
	mustWrite(t, filepath.Join(root, "folder", "a.md"), "a")
	service := NewService()
	before, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	folder := before.Tree[0]
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	looked, err := inspectEntryIdentity(directory, "folder")
	if err != nil || looked.created != folder.Created || looked.identity != folder.Identity {
		t.Fatalf("one look says %+v, the listing %+v (%v)", looked, folder, err)
	}

	if err = os.Rename(filepath.Join(root, "folder"), filepath.Join(root, "moved")); err != nil {
		t.Fatal(err)
	}
	after, err := service.Refresh()
	if err != nil {
		t.Fatal(err)
	}
	moved := after.Tree[0]
	for _, pair := range [][2]Entry{{folder, moved}, {folder.Children[0], moved.Children[0]}} {
		if pair[0].Created == "" || pair[0].Created != pair[1].Created || pair[0].Identity != pair[1].Identity {
			t.Fatalf("%+v became %+v", pair[0], pair[1])
		}
	}
}
