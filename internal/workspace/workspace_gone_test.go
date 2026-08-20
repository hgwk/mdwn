package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A workspace on a removable drive or renamed in Finder while MDWN is open is
// the ordinary way this happens. openStableDirectory returns the bare errno from
// opening the root, so reading said only "no such file or directory" - naming
// nothing - and saving said "cannot be written here", which blames permissions
// at a location that no longer exists. The phrase for this already exists.
func TestTheWorkspaceItselfGoingAwayIsReportedAsSuch(t *testing.T) {
	parent := resolvedTempDir(t)
	root := filepath.Join(parent, "notes")
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("# note\n"), 0o644); err != nil {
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

	// Moved rather than deleted: the reader's documents still exist somewhere,
	// which is exactly why the message must not read as a permission problem.
	if err := os.Rename(root, filepath.Join(parent, "notes-moved")); err != nil {
		t.Fatal(err)
	}

	for name, run := range map[string]func() error{
		"read": func() error { _, readErr := service.Read(path); return readErr },
		"save": func() error { _, saveErr := service.Save(path, "# note\nedited\n", document.Version); return saveErr },
	} {
		err := run()
		if err == nil {
			t.Errorf("%s: no refusal with the workspace gone", name)
			continue
		}
		if !strings.Contains(err.Error(), ErrWorkspaceMissing.Error()) {
			t.Errorf("%s: %q does not say the workspace folder is missing", name, err)
		}
		if !strings.Contains(err.Error(), "notes") {
			t.Errorf("%s: %q does not name the workspace", name, err)
		}
	}
}

// The folder inside the workspace going away is a different situation, and it
// keeps its own message: something can still be recreated there.
func TestAFolderInsideTheWorkspaceKeepsItsOwnRefusal(t *testing.T) {
	root := resolvedTempDir(t)
	sub := filepath.Join(root, "sub")
	if err := os.Mkdir(sub, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(sub, "note.md")
	if err := os.WriteFile(path, []byte("# note\n"), 0o644); err != nil {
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
	if err := os.RemoveAll(sub); err != nil {
		t.Fatal(err)
	}

	_, err = service.Save(path, "# note\nedited\n", document.Version)
	if err == nil {
		t.Fatal("saved into a folder that is gone")
	}
	if strings.Contains(err.Error(), ErrWorkspaceMissing.Error()) {
		t.Fatalf("a missing folder was reported as a missing workspace: %v", err)
	}
	if !strings.Contains(err.Error(), "sub") {
		t.Fatalf("refusal does not name the folder: %v", err)
	}
}
