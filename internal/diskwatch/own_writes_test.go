package diskwatch

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Long enough that a change told at all would have been told by then.
const quiet = 1500 * time.Millisecond

func expectNoChange(t *testing.T, changes chan struct{}, what string) {
	t.Helper()
	select {
	case <-changes:
		t.Fatalf("%s was told", what)
	case <-time.After(quiet):
	}
}

// waitOut waits out whatever the setup is still being told about.
func waitOut(changes chan struct{}) {
	for {
		select {
		case <-changes:
		case <-time.After(quiet):
			return
		}
	}
}

// A save as the app makes one: the new text written to a hidden candidate
// beside the document, then put in the document's place.
func saveAsTheAppDoes(t *testing.T, document, text string) {
	t.Helper()
	candidate := filepath.Join(filepath.Dir(document), saveCandidatePrefix+"0123abcd")
	if err := os.WriteFile(candidate, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(candidate, document); err != nil {
		t.Fatal(err)
	}
}

func TestTheAppsOwnSaveIsNotTold(t *testing.T) {
	root, changes, watcher := watched(t)
	document := filepath.Join(root, "notes", "a.md")
	if err := os.WriteFile(document, []byte("old"), 0o644); err != nil {
		t.Fatal(err)
	}
	expectChange(t, changes, "a document made by another program")
	waitOut(changes)

	watcher.ExpectWrite(document)
	saveAsTheAppDoes(t, document, "new")

	expectNoChange(t, changes, "the app's own save")
}

func TestAnotherProgramsWriteBesideTheAppsSaveIsTold(t *testing.T) {
	root, changes, watcher := watched(t)
	document := filepath.Join(root, "a.md")

	watcher.ExpectWrite(document)
	saveAsTheAppDoes(t, document, "ours")
	if err := os.WriteFile(filepath.Join(root, "b.md"), []byte("theirs"), 0o644); err != nil {
		t.Fatal(err)
	}

	expectChange(t, changes, "a write to another document")
}

func TestAWriteAfterTheAppsWindowIsTold(t *testing.T) {
	saved := ownWindow
	ownWindow = 100 * time.Millisecond
	t.Cleanup(func() { ownWindow = saved })
	root, changes, watcher := watched(t)
	document := filepath.Join(root, "a.md")

	watcher.ExpectWrite(document)
	time.Sleep(300 * time.Millisecond)
	if err := os.WriteFile(document, []byte("theirs"), 0o644); err != nil {
		t.Fatal(err)
	}

	expectChange(t, changes, "a write to the document long after the app's")
}

func TestExpectingAPathOutsideTheRootChangesNothing(t *testing.T) {
	root, changes, watcher := watched(t)

	watcher.ExpectWrite(filepath.Join(filepath.Dir(root), "elsewhere.md"))
	watcher.ExpectWrite(root)
	if err := os.WriteFile(filepath.Join(root, "a.md"), []byte("new"), 0o644); err != nil {
		t.Fatal(err)
	}

	expectChange(t, changes, "a write to a document not expected")
}
