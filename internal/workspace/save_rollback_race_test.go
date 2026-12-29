//go:build darwin || linux

package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

// A save finds that another program wrote first and puts that text back. The
// other program can write once more in between, and that is the text to keep.
func TestPuttingATextBackDoesNotRemoveOneWrittenMeanwhile(t *testing.T) {
	root := t.TempDir()
	note := filepath.Join(root, "note.md")
	for path, text := range map[string]string{note: "theirs", filepath.Join(root, "candidate"): "ours"} {
		if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	candidate, err := os.Stat(filepath.Join(root, "candidate"))
	if err != nil {
		t.Fatal(err)
	}
	err = commitExistingSave(directory, "candidate", "note.md", candidate, func(string) error {
		beside := filepath.Join(root, "beside")
		if err := os.WriteFile(beside, []byte("theirs again"), 0o644); err != nil {
			t.Fatal(err)
		}
		if err := os.Rename(beside, note); err != nil {
			t.Fatal(err)
		}
		return ErrConflict
	})
	if !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	if mayRemoveSaveCandidate(err) {
		_ = directory.remove("candidate") // as Save does
	}
	if text, err := os.ReadFile(note); err != nil || string(text) != "theirs again" {
		t.Fatalf("the document reads %q, %v", text, err)
	}
}
