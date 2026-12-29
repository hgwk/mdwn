package cli

import (
	"os"
	"path/filepath"
	"testing"
)

// The system follows a link before it goes up from there, so cat and every
// other command read another file than the text of the path suggests.
func TestGoingUpFromALinkedFolderIsWhereTheSystemGoes(t *testing.T) {
	root, _ := filepath.EvalSymlinks(t.TempDir())
	for _, path := range []string{"w/a.md", "w/only-here.md", "o/a.md", "o/in/b.md"} {
		if err := os.MkdirAll(filepath.Dir(filepath.Join(root, path)), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(root, path), nil, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink(filepath.Join(root, "o/in"), filepath.Join(root, "w/link")); err != nil {
		t.Fatal(err)
	}
	for _, each := range []struct{ folder, typed, want string }{
		{"w", "link/../a.md", "o/a.md"},
		{"w/link", "../a.md:3", "o/a.md"},
		{"w", "link/../only-here.md", ""},
		{"w", "../o/a.md", "o/a.md"},
		{"w", "link/b.md", "w/link/b.md"},
	} {
		found, err := resolveTarget(each.typed, filepath.Join(root, each.folder), "")
		if each.want == "" {
			if err == nil {
				t.Errorf("%s opened %s, which cat does not find", each.typed, found.path)
			}
		} else if err != nil || found.path != filepath.Join(root, each.want) {
			t.Errorf("%s from %s is %s (%v), want %s", each.typed, each.folder, found.path, err, each.want)
		}
	}
}
