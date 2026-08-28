package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Dragging a folder onto one of its own subfolders was refused with "a folder
// cannot be moved into itself" - the reader dropped it on a different folder, so
// that is not what they did, and it named neither the folder nor where they
// dropped it. Every other refusal here quotes the names.
func TestMovingAFolderIntoItsOwnDescendantSaysWhere(t *testing.T) {
	root := resolvedTempDir(t)
	parent := filepath.Join(root, "parent")
	child := filepath.Join(parent, "child")
	if err := os.MkdirAll(child, 0o755); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	_, err := service.Move(parent, child, currentIdentity(t, service, parent), currentIdentity(t, service, child))
	if err == nil {
		t.Fatal("expected the descendant move to be refused")
	}
	message := err.Error()
	if !strings.Contains(message, `"parent"`) || !strings.Contains(message, `"child"`) {
		t.Fatalf("the refusal names neither end of the move: %q", message)
	}
	if strings.Contains(message, "into itself") {
		t.Fatalf("a descendant is not itself: %q", message)
	}
}

func TestMovingAFolderOntoItselfSaysSo(t *testing.T) {
	root := resolvedTempDir(t)
	folder := filepath.Join(root, "parent")
	if err := os.Mkdir(folder, 0o755); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, folder)

	_, err := service.Move(folder, folder, identity, identity)
	if err == nil {
		t.Fatal("expected the move onto itself to be refused")
	}
	message := err.Error()
	if !strings.Contains(message, `"parent"`) {
		t.Fatalf("the refusal does not name the folder: %q", message)
	}
	if !strings.Contains(message, "into itself") {
		t.Fatalf("this one really is itself, and should say so: %q", message)
	}
}

// Renaming onto a name that is taken was refused with "an item with that name
// already exists" - the one branch of that switch that names nothing, while
// every other branch beside it quotes the name, and while creating onto a taken
// name already answers with the name. Moving lands in the same branch, and
// there the loss is worse: the reader dropped a file on a folder and is told
// something is in the way without being told what.
func TestRenamingOntoATakenNameSaysWhichName(t *testing.T) {
	root := resolvedTempDir(t)
	if err := os.WriteFile(filepath.Join(root, "keep.md"), []byte("keep\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "taken.md"), []byte("taken\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	source := filepath.Join(root, "keep.md")
	_, err := service.Rename(source, "taken.md", currentIdentity(t, service, source))
	if err == nil {
		t.Fatal("expected the rename onto a taken name to be refused")
	}
	if message := err.Error(); !strings.Contains(message, `"taken.md"`) {
		t.Fatalf("the refusal does not name what is in the way: %q", message)
	}
}

func TestMovingOntoATakenNameSaysWhichName(t *testing.T) {
	root := resolvedTempDir(t)
	folder := filepath.Join(root, "folder")
	if err := os.MkdirAll(folder, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "spec.md"), []byte("outer\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(folder, "spec.md"), []byte("inner\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	source := filepath.Join(root, "spec.md")
	_, err := service.Move(source, folder, currentIdentity(t, service, source), currentIdentity(t, service, folder))
	if err == nil {
		t.Fatal("expected the move onto a taken name to be refused")
	}
	if message := err.Error(); !strings.Contains(message, `"spec.md"`) {
		t.Fatalf("the refusal does not name what is in the way: %q", message)
	}
}
