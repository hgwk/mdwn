package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The identity guard is right to refuse: driven in the running app, replacing a
// document on disk and then trashing it left the stranger's file untouched. But
// what the reader got was "entry was not verified; nothing was changed" - internal
// wording that names neither what happened nor the one thing that clears it.
// Reopening the document does not: only reopening the folder refreshes the
// identity the tree holds, which was measured in the app as well.
func TestAnUnverifiedEntryRefusalSaysWhatHappenedAndWhatClearsIt(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "mine.md")
	if err := os.WriteFile(path, []byte("# mine\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	service := NewService()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	var identity string
	for _, entry := range snapshot.Tree {
		if entry.Name == "mine.md" {
			identity = entry.Identity
		}
	}
	if identity == "" {
		t.Fatal("no identity for the document")
	}

	// Someone replaces the file at that path with a different one.
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("# someone else\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	// SetFinderLabel is one of the nine operations that share this refusal.
	_, err = service.SetFinderLabel(path, identity, 3)
	if err == nil {
		t.Fatal("changed a file that is not the one the tree listed")
	}
	message := err.Error()
	for _, want := range []string{"mine.md", "is not what MDWN listed here", "nothing was changed", "Open the folder again"} {
		if !strings.Contains(message, want) {
			t.Errorf("refusal does not say %q: %v", want, err)
		}
	}
	if strings.Contains(message, "not verified") {
		t.Errorf("refusal still uses internal wording: %v", err)
	}
}
