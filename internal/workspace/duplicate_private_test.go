//go:build !windows

package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

// Nobody else could read the document, and everybody could read its copy.
func TestACopyIsNoMoreReadableThanItsDocument(t *testing.T) {
	for mode, want := range map[os.FileMode]os.FileMode{0o600: 0o600, 0o640: 0o640, 0o644: 0o644, 0o444: 0o644} {
		root := t.TempDir()
		path := filepath.Join(root, "note.md")
		if err := os.WriteFile(path, []byte("text\n"), 0o600); err != nil {
			t.Fatal(err)
		}
		if err := os.Chmod(path, mode); err != nil {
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
		copied, err := service.Duplicate(path, document.Identity)
		if err != nil {
			t.Fatal(err)
		}
		info, err := os.Stat(copied.Document.Path)
		if err != nil {
			t.Fatal(err)
		}
		if info.Mode().Perm() != want {
			t.Errorf("a copy of %v is %v, want %v", mode, info.Mode().Perm(), want)
		}
	}
}
