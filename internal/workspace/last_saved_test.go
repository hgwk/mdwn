package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

// The watch over the folder tells the app's own save from another program's
// write by this: it has to be what a look at the document finds.
func TestLastSavedIsWhatIsOnDiskUntilAnotherProgramWrites(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("first\n"), 0o644); err != nil {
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
	saved, err := service.Save(path, "second\n", document.Version, document.Identity)
	if err != nil {
		t.Fatal(err)
	}
	info, err := os.Lstat(path)
	if err != nil {
		t.Fatal(err)
	}
	if modified, size := service.LastSaved(); !modified.Equal(info.ModTime()) || size != info.Size() {
		t.Fatalf("saved %v %d, on disk %v %d", modified, size, info.ModTime(), info.Size())
	}
	if err := os.WriteFile(path, []byte("theirs\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Save(path, "third\n", saved.Version, saved.Identity); err == nil {
		t.Fatal("a changed document was written over")
	}
	if modified, _ := service.LastSaved(); !modified.IsZero() {
		t.Fatal("a stopped save left something")
	}
}
