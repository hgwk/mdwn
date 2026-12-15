package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestRevealablePathAnswersOnlyForWhatIsInsideTheWorkspace(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "note.md"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	if got, err := service.RevealablePath(filepath.Join(root, "note.md")); err != nil || filepath.Base(got) != "note.md" {
		t.Fatalf("inside: %q %v", got, err)
	}
	if _, err := service.RevealablePath(filepath.Join(root, "gone.md")); err == nil {
		t.Fatal("answered for an entry that is not there")
	}
	if _, err := service.RevealablePath(filepath.Join(t.TempDir(), "elsewhere.md")); err == nil {
		t.Fatal("answered for a path outside the workspace")
	}
}
