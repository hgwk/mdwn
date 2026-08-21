package workspace

import (
	"errors"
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
			_, err := service.Save(filepath.Join(root, "gone", "x.md"), "hi", "", "")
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

// The configured Trash is the fallback for platforms without a system one, so
// it never runs on macOS - but it wrapped renameNoReplace's error with %w, and
// that error is an *os.LinkError carrying both absolute paths. A refusal there
// has to hold to the same rule as every other one.
func TestConfiguredTrashRefusalCarriesNoPath(t *testing.T) {
	root := resolvedTempDir(t)
	source := filepath.Join(root, "note.md")
	if err := os.WriteFile(source, []byte("# note\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	// A Trash directory that exists but cannot be written to makes the rename
	// fail after the availability check has passed.
	trash := filepath.Join(root, "trash")
	if err := os.Mkdir(trash, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(trash, 0o700) })

	err := moveToConfiguredTrash(source, trash)
	if err == nil {
		t.Fatal("moved into a Trash that cannot be written to")
	}
	if strings.Contains(err.Error(), root) {
		t.Fatalf("refusal carries the absolute path: %v", err)
	}
	if !strings.Contains(err.Error(), "note.md") {
		t.Fatalf("refusal does not name the document: %v", err)
	}
}

func TestWorkspaceRefusalNeverWrapsAnAbsolutePath(t *testing.T) {
	root := filepath.Join(string(filepath.Separator), "private", "reader", "workspace")
	for _, cause := range []error{
		&os.PathError{Op: "open", Path: root, Err: errors.New("device failed")},
		errors.New("backend included " + root),
	} {
		err := workspaceRefusal(cause, root)
		if strings.Contains(err.Error(), root) {
			t.Fatalf("workspace refusal leaked its path: %v", err)
		}
		if !strings.Contains(err.Error(), "workspace") {
			t.Fatalf("workspace refusal lost the folder name: %v", err)
		}
	}
}

func TestDuplicateRefusalStripsFilesystemPaths(t *testing.T) {
	root := resolvedTempDir(t)
	cause := &os.PathError{Op: "write", Path: filepath.Join(root, "note copy.md"), Err: errors.New("disk full")}
	err := duplicateRefusal("note copy.md", "could not be written", cause)
	if strings.Contains(err.Error(), root) || !strings.Contains(err.Error(), "note copy.md") {
		t.Fatalf("unsafe duplicate refusal: %v", err)
	}
}
