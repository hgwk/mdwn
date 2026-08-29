package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestRejectsOutsideWorkspace(t *testing.T) {
	service := NewService()
	if _, err := service.Open(t.TempDir()); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Read(filepath.Join(t.TempDir(), "outside.md")); err == nil {
		t.Fatal("expected path outside workspace to be rejected")
	}
}

func TestDuplicateUsesAvailableName(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("content"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "note copy.md"), nil, 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, path)
	duplicate, err := service.Duplicate(path, identity)
	if err != nil {
		t.Fatal(err)
	}
	if !duplicate.Applied || duplicate.Warning != "" || duplicate.Identity == "" {
		t.Fatalf("unexpected duplicate outcome: %#v", duplicate)
	}
	if duplicate.Document.Identity != duplicate.Identity {
		t.Fatalf("duplicate result identity mismatch: %#v", duplicate)
	}
	if duplicate.Document.Name != "note copy 2.md" || duplicate.Document.Content != "content" {
		t.Fatalf("unexpected duplicate: %#v", duplicate)
	}
}

// A copy must never land on a file that is already there, and on a
// case-insensitive filesystem - which is what macOS formats by default - "note
// copy.md" and "NOTE COPY.MD" are the same file. The test above only puts the
// exact name in the way, which on such a volume is the easy half: the hard half
// is a name that collides only by case, and it is the one a reader creates by
// typing the copy's name themselves.
//
// Asserted on the bytes rather than on the name the copy ends up with, because
// the two differ by filesystem and only one of them is a promise. Where names
// fold together the copy has to step around to "note copy 2.md"; where they do
// not, "note copy.md" is free and correct. Untouched is true on both.
func TestDuplicateNeverLandsOnANameThatFoldsOntoAnExistingFile(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("mine"), 0o644); err != nil {
		t.Fatal(err)
	}
	const squatter = "NOTE COPY.MD"
	if err := os.WriteFile(filepath.Join(root, squatter), []byte("someone else's"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	duplicate, err := service.Duplicate(path, currentIdentity(t, service, path))
	if err != nil {
		t.Fatal(err)
	}

	kept, err := os.ReadFile(filepath.Join(root, squatter))
	if err != nil {
		t.Fatalf("the file that was already there is gone: %v", err)
	}
	if string(kept) != "someone else's" {
		t.Fatalf("the copy was written over it: %q", string(kept))
	}
	if duplicate.Document.Content != "mine" {
		t.Fatalf("the copy does not hold the original's bytes: %q", duplicate.Document.Content)
	}
	copied, err := os.ReadFile(duplicate.Document.Path)
	if err != nil || string(copied) != "mine" {
		t.Fatalf("the copy is not on disk where it says it is: %v %q", err, string(copied))
	}
}
