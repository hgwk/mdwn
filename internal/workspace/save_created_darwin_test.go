//go:build darwin

package workspace

import (
	"os"
	"path/filepath"
	"syscall"
	"testing"
	"time"
)

// A save puts a new file in the document's place. Finder showed every document
// as made at its last autosave, and the day it was made was gone for good.
func TestASaveKeepsTheDayTheDocumentWasMade(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("first\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	// A time before the file was made moves the day it was made back with it.
	made := time.Date(2020, 1, 2, 3, 4, 5, 0, time.UTC)
	if err := os.Chtimes(path, made, made); err != nil {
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
	if _, err := service.Save(path, "second\n", document.Version, document.Identity); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	born := info.Sys().(*syscall.Stat_t).Birthtimespec
	if got := time.Unix(born.Sec, born.Nsec); !got.Equal(made) {
		t.Errorf("made %v, want %v", got, made)
	}
	if time.Since(info.ModTime()) > time.Minute {
		t.Errorf("last changed %v, though it was saved just now", info.ModTime())
	}
}
