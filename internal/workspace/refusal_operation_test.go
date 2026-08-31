package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A refusal names what the reader asked for. Permission denied used to be
// reported as "cannot be created here" whatever the operation was, because one
// wording served every caller: measured in the running app, clicking an
// unreadable document to open it said "\"unreadable.md\" cannot be created here",
// and the Rename dialog said "\"note.md\" cannot be created here" about a rename.
// Nothing was being created in either case.

func TestReadingAnUnreadableDocumentSaysItCannotBeRead(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "unreadable.md")
	if err := os.WriteFile(path, []byte("# Note\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(path, 0o000); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(path, 0o644) })

	_, err := service.Read(path)

	if err == nil {
		t.Fatal("expected a refusal")
	}
	if strings.Contains(err.Error(), root) {
		t.Fatalf("leaks an absolute path: %v", err)
	}
	if err.Error() != `"unreadable.md" cannot be read` {
		t.Fatalf("got %q", err.Error())
	}
}

func TestRenamingInsideAnUnwritableFolderSaysItCannotBeRenamed(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	folder := filepath.Join(root, "locked")
	if err := os.Mkdir(folder, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(folder, "note.md")
	if err := os.WriteFile(path, []byte("# Note\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, path)
	if err := os.Chmod(folder, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(folder, 0o755) })

	_, err := service.Rename(path, "renamed.md", identity)

	if err == nil {
		t.Fatal("expected a refusal")
	}
	if strings.Contains(err.Error(), root) {
		t.Fatalf("leaks an absolute path: %v", err)
	}
	if err.Error() != `"note.md" cannot be renamed here` {
		t.Fatalf("got %q", err.Error())
	}
}

func TestMovingIntoAnUnwritableFolderSaysItCannotBeMoved(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	folder := filepath.Join(root, "locked")
	if err := os.Mkdir(folder, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "real.md")
	if err := os.WriteFile(path, []byte("# Real\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, path)
	folderIdentity := currentIdentity(t, service, folder)
	if err := os.Chmod(folder, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(folder, 0o755) })

	_, err := service.Move(path, folder, identity, folderIdentity)

	if err == nil {
		t.Fatal("expected a refusal")
	}
	if err.Error() != `"real.md" cannot be moved here` {
		t.Fatalf("got %q", err.Error())
	}
}

// Creating is the one operation the old wording was right for, and it keeps it.
func TestCreatingInsideAnUnwritableFolderStillSaysCreated(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(root, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(root, 0o755) })

	_, err := service.Create(root, "fresh.md")

	if err == nil {
		t.Fatal("expected a refusal")
	}
	if err.Error() != `"fresh.md" cannot be created here` {
		t.Fatalf("got %q", err.Error())
	}
}

// A file handed over by Finder that is not there cannot be said to have left
// this workspace: it may never have been in it, and at the point the path fails
// to resolve there is no way to know. Measured in the app, double-clicking a
// deleted file in another folder answered "is no longer in this workspace" while
// a different workspace was open. That wording stays where it is earned - on a
// document this workspace listed, where the frontend's classifier depends on it.
func TestOpeningAMissingFinderFileSaysItCouldNotBeFound(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	_, err := service.OpenFile(filepath.Join(root, "vanished.md"))

	if err == nil {
		t.Fatal("expected a refusal")
	}
	if err.Error() != `"vanished.md" could not be found` {
		t.Fatalf("got %q", err.Error())
	}
}

// The contract the frontend classifies on is untouched: a document this
// workspace listed and that has since gone still reports the workspace wording,
// which document-save-issue.ts turns into the recovery banner.
func TestReadingAMissingListedDocumentKeepsTheWorkspaceWording(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	_, err := service.Read(filepath.Join(root, "gone.md"))

	if err == nil {
		t.Fatal("expected a refusal")
	}
	if err.Error() != `"gone.md" is no longer in this workspace` {
		t.Fatalf("got %q", err.Error())
	}
}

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
