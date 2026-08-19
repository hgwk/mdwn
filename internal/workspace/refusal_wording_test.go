package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// entryRefusal exists because MDWN's absolute paths must not reach the reader,
// but two doors bypassed it. os.Lstat and the openat calls report the path they
// tried, so a folder that another program removed put the whole absolute path in
// the banner, and a document that vanished produced a bare errno naming nothing
// at all. A refusal has to name the item and never a path.
func TestRefusalsNameTheItemAndCarryNoPath(t *testing.T) {
	root := resolvedTempDir(t)
	if err := os.WriteFile(filepath.Join(root, "plain.md"), []byte("# plain\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	cases := []struct {
		what  string
		names string
		run   func() error
	}{
		{"save into a folder that is not there", "gone", func() error {
			_, err := service.Save(filepath.Join(root, "gone", "x.md"), "hi", "")
			return err
		}},
		{"create in a folder that is not there", "gone", func() error {
			_, err := service.Create(filepath.Join(root, "gone"), "new.md")
			return err
		}},
		{"read a document that is not there", "ghost.md", func() error {
			_, err := service.Read(filepath.Join(root, "ghost.md"))
			return err
		}},
	}

	for _, test := range cases {
		err := test.run()
		if err == nil {
			t.Errorf("%s: no refusal", test.what)
			continue
		}
		if strings.Contains(err.Error(), root) {
			t.Errorf("%s: refusal carries the absolute path: %v", test.what, err)
		}
		if !strings.Contains(err.Error(), test.names) {
			t.Errorf("%s: refusal does not name %q: %v", test.what, test.names, err)
		}
	}
}
