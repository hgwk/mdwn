package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// leaveSave puts a file in the folder as a save that was cut off would have.
func leaveSave(t *testing.T, folder, name, content string) string {
	t.Helper()
	path := filepath.Join(folder, name)
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestWhatACutOffSaveLeftIsClearedOnceItIsKnownToBeNobodysText(t *testing.T) {
	long := time.Now().Add(-2 * leftSaveAge)
	exchange := func(at time.Time) string { return exchangeSaveName("old text", "new text", at) }
	for _, each := range []struct {
		what, name, content string
		stays               bool
	}{
		{"a text cut short", candidateSaveName(long), "new te", false},
		{"the reader's text, not yet put in place", exchange(long), "new text", false},
		{"the text it replaced", exchange(long), "old text", false},
		{"another program's, written as the save was", exchange(long), "their text", true},
		{"one that may still be under way", candidateSaveName(time.Now()), "new te", true},
		{"one that may still be under way, replaced", exchange(time.Now()), "old text", true},
		{"a name from an older MDWN, which says nothing", ".mdwn-save-0123456789abcdef01234567", "text", true},
		{"a hidden file of somebody else's", ".mdwn-save-new-notes", "text", true},
	} {
		t.Run(each.what, func(t *testing.T) {
			root := t.TempDir()
			folder := filepath.Join(root, "in")
			if err := os.Mkdir(folder, 0o755); err != nil {
				t.Fatal(err)
			}
			left := leaveSave(t, folder, each.name, each.content)
			snapshot, err := NewService().Open(root)
			if err != nil {
				t.Fatal(err)
			}
			if len(snapshot.Tree) != 1 || len(snapshot.Tree[0].Children) != 0 {
				t.Fatalf("the listing shows %v", snapshot.Tree)
			}
			_, err = os.Stat(left)
			if stays := err == nil; stays != each.stays {
				t.Fatalf("stays = %v, want %v", stays, each.stays)
			}
		})
	}
}

func TestAFolderNamedLikeALeftSaveStays(t *testing.T) {
	root := t.TempDir()
	folder := filepath.Join(root, candidateSaveName(time.Now().Add(-2*leftSaveAge)))
	if err := os.Mkdir(folder, 0o755); err != nil {
		t.Fatal(err)
	}
	if _, err := NewService().Open(root); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(folder); err != nil {
		t.Fatal(err)
	}
}

func hiddenIn(t *testing.T, folder string) []string {
	t.Helper()
	entries, err := os.ReadDir(folder)
	if err != nil {
		t.Fatal(err)
	}
	var hidden []string
	for _, entry := range entries {
		if strings.HasPrefix(entry.Name(), ".") {
			hidden = append(hidden, entry.Name())
		}
	}
	return hidden
}
