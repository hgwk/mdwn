package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A moved workspace and an unmounted volume both surface as ENOENT. Report the
// safe common fact - unavailable - and retain its identity for when it returns.
func TestTheWorkspaceItselfGoingAwayIsReportedUnavailable(t *testing.T) {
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
		"save": func() error {
			_, saveErr := service.Save(path, "# note\nedited\n", document.Version, document.Identity)
			return saveErr
		},
	} {
		err := run()
		if err == nil {
			t.Errorf("%s: no refusal with the workspace gone", name)
			continue
		}
		if !errors.Is(err, ErrWorkspaceUnavailable) {
			t.Errorf("%s: %q does not say the workspace is unavailable", name, err)
		}
		want := ErrWorkspaceUnavailable.Error() + `: "notes"`
		if err.Error() != want {
			t.Errorf("%s: refusal = %q, want %q", name, err, want)
		}
		if !strings.Contains(err.Error(), "notes") {
			t.Errorf("%s: %q does not name the workspace", name, err)
		}
	}
}

func TestNestedDocumentCannotHideThatTheWorkspaceMoved(t *testing.T) {
	parent := resolvedTempDir(t)
	root := filepath.Join(parent, "notes")
	sub := filepath.Join(root, "sub")
	if err := os.MkdirAll(sub, 0o755); err != nil {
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
	if err = os.Rename(root, filepath.Join(parent, "notes-moved")); err != nil {
		t.Fatal(err)
	}

	for name, run := range map[string]func() error{
		"read": func() error { _, readErr := service.Read(path); return readErr },
		"save": func() error {
			_, saveErr := service.Save(path, "# changed\n", document.Version, document.Identity)
			return saveErr
		},
	} {
		err = run()
		if !errors.Is(err, ErrWorkspaceUnavailable) {
			t.Errorf("%s: nested component masked unavailable workspace: %v", name, err)
		}
		if strings.Contains(err.Error(), parent) {
			t.Errorf("%s: refusal leaks an absolute path: %v", name, err)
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

	_, err = service.Save(path, "# note\nedited\n", document.Version, document.Identity)
	if err == nil {
		t.Fatal("saved into a folder that is gone")
	}
	if errors.Is(err, ErrWorkspaceUnavailable) || errors.Is(err, ErrWorkspaceReplaced) {
		t.Fatalf("a missing parent was reported as a workspace failure: %v", err)
	}
	if !errors.Is(err, ErrParentMissing) || !strings.Contains(err.Error(), "sub") {
		t.Fatalf("refusal does not name the folder: %v", err)
	}
}

func TestParentFolderReplacedByAFileKeepsTypedRefusal(t *testing.T) {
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
	if err = os.RemoveAll(sub); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(sub, []byte("not a folder\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	_, err = service.Save(path, "changed\n", document.Version, document.Identity)
	if !errors.Is(err, ErrParentMissing) {
		t.Fatalf("replacement file hid the missing parent contract: %v", err)
	}
	want := `"sub" ` + ErrParentMissing.Error()
	if err.Error() != want {
		t.Fatalf("refusal = %q, want %q", err, want)
	}
	if strings.Contains(err.Error(), root) {
		t.Fatalf("refusal leaks an absolute path: %v", err)
	}
}
