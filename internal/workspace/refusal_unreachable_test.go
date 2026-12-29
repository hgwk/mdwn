package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The same wording, third instance. Measured in the running app: with the
// workspace folder itself made unreadable under an open document, typing into
// it and letting the save run said "renamed.md" cannot be created here.
// Nothing was being created - the document exists, and the reader was saving
// it. A folder that merely lost its write bit already answered "cannot be
// written here", so only the unreachable-folder path was still borrowing the
// create wording.
func TestSavingIntoAnUnreachableWorkspaceDoesNotSayCreated(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("# Note\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Chmod(root, 0o000); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(root, 0o755) })

	_, err = service.Save(path, "# Note edited\n", document.Version, document.Identity)

	if err == nil {
		t.Fatal("expected a refusal")
	}
	if strings.Contains(err.Error(), root) {
		t.Fatalf("leaks an absolute path: %v", err)
	}
	if strings.Contains(err.Error(), "created") {
		t.Fatalf("nothing was being created: %q", err.Error())
	}
	// The banner shows this beside the document it belongs to, and a failure can
	// belong to a document other than the one on screen, so it has to be named.
	if !strings.Contains(err.Error(), `"note.md"`) {
		t.Fatalf("does not name the document: %q", err.Error())
	}
}

// The door that fix missed. Every operation resolves its path through
// resolveWithinRoot, which walks the components rejecting symbolic links, and a
// folder that is readable but not searchable - mode 444 - lets that walk list the
// folder and then fail os.Lstat on the document inside it. That failure was
// reported with the create wording, so clicking a document to read it said
// "\"inside.md\" cannot be created here" and a rename said the same. Measured in
// the running app and pinned here for each operation that goes through the walk.
//
// The walk cannot name the operation - every one of them uses it - so it says
// what is true of all of them: the path could not be examined, and permissions
// are why.
func TestOperationsThroughAnUnsearchableFolderDoNotSayCreated(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root searches every folder, so the walk never fails")
	}
	root := resolvedTempDir(t)
	sub := filepath.Join(root, "nosearch")
	if err := os.Mkdir(sub, 0o755); err != nil {
		t.Fatal(err)
	}
	inside := filepath.Join(sub, "inside.md")
	if err := os.WriteFile(inside, []byte("# inside\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(sub, 0o444); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(sub, 0o755) })

	attempts := map[string]func() error{
		"read": func() error { _, err := service.Read(inside); return err },
		"rename": func() error {
			_, err := service.Rename(inside, "other.md", "")
			return err
		},
		"trash": func() error { _, err := service.Trash(inside, "some-identity"); return err },
	}
	for name, attempt := range attempts {
		t.Run(name, func(t *testing.T) {
			err := attempt()
			if err == nil {
				t.Fatal("the operation should have been refused")
			}
			message := err.Error()
			if strings.Contains(message, "created") {
				t.Fatalf("a %s reported as a creation: %s", name, message)
			}
			if !strings.Contains(message, `"inside.md"`) {
				t.Fatalf("does not name the document: %s", message)
			}
			if !strings.Contains(message, "permissions") {
				t.Fatalf("does not say permissions are why: %s", message)
			}
			if strings.Contains(message, root) {
				t.Fatalf("puts the reader's folders on screen: %s", message)
			}
		})
	}
}

// The other door into the same wording, and the reason the two are separate
// tests: a folder that is searchable but not readable - mode 111 - lets the
// component walk lstat its way through, and the failure comes one step later,
// when the folder itself is opened. Measured: read and rename both said
// "\"sub\" cannot be created here". The name is the folder here rather than the
// document, which is the more useful of the two; the verb was the wrong part.
func TestOpeningAnUnreadableFolderOnTheWayDoesNotSayCreated(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root reads every folder, so the open never fails")
	}
	root := resolvedTempDir(t)
	sub := filepath.Join(root, "sub")
	if err := os.Mkdir(sub, 0o755); err != nil {
		t.Fatal(err)
	}
	inside := filepath.Join(sub, "inside.md")
	if err := os.WriteFile(inside, []byte("# inside\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(sub, 0o111); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(sub, 0o755) })

	attempts := map[string]func() error{
		"read":   func() error { _, err := service.Read(inside); return err },
		"rename": func() error { _, err := service.Rename(inside, "other.md", ""); return err },
	}
	for name, attempt := range attempts {
		t.Run(name, func(t *testing.T) {
			err := attempt()
			if err == nil {
				t.Fatal("the operation should have been refused")
			}
			message := err.Error()
			if strings.Contains(message, "created") {
				t.Fatalf("a %s reported as a creation: %s", name, message)
			}
			if !strings.Contains(message, "permissions") {
				t.Fatalf("does not say permissions are why: %s", message)
			}
			if strings.Contains(message, root) {
				t.Fatalf("puts the reader's folders on screen: %s", message)
			}
		})
	}
}
