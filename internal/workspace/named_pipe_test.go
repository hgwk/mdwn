//go:build !windows

package workspace

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"golang.org/x/sys/unix"
)

// Opening a named pipe waits for a writer that may never come, and whatever
// waits in here holds up the whole window.
func TestANamedPipeHoldsNothingUp(t *testing.T) {
	root := resolvedTempDir(t)
	note, pipe := filepath.Join(root, "note.md"), filepath.Join(root, "pipe.md")
	if err := os.WriteFile(note, []byte("# note\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := unix.Mkfifo(pipe, 0o600); err != nil {
		t.Skip(err)
	}
	inTime := func(name string, run func() error, refused bool) {
		t.Helper()
		done := make(chan error, 1)
		go func() { done <- run() }()
		select {
		case err := <-done:
			if (err != nil) != refused {
				t.Errorf("%s: %v", name, err)
			}
		case <-time.After(3 * time.Second):
			t.Fatalf("%s is still waiting", name)
		}
	}
	service := NewService()
	inTime("the folder", func() error { _, err := service.Open(root); return err }, false)
	inTime("listing it again", func() error { _, err := service.Refresh(); return err }, false)
	inTime("the document beside it", func() error { _, err := NewService().OpenFile(note); return err }, false)
	inTime("the pipe", func() error { _, err := NewService().OpenFile(pipe); return err }, true)
	inTime("comparing with the pipe", func() error { _, err := service.ReadToCompare(pipe); return err }, true)

	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	// Put in a document's place after the path was looked at.
	inTime("reading past the look", func() error { _, _, err := readDocumentIn(directory, "pipe.md", pipe, openRefusal, true); return err }, true)
	inTime("saving over it", func() error { _, err := openSaveSource(directory, "pipe.md"); return err }, true)
}
