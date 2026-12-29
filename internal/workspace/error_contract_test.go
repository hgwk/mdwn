package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The frontend recognises these refusals by matching messages that cross the
// Wails bridge - see frontend/src/lib/document-save-issue.ts and the startup
// handler in frontend/src/hooks/use-workspace.ts. Nothing else connects the two
// sides, so rewording a sentinel silently stops the conflict prompt, restore
// offer, read-only note or remembered-workspace rule from firing.
// Changing a phrase here means changing it there in the same commit.
func TestErrorPhrasesTheFrontendMatchesOn(t *testing.T) {
	contract := map[string]struct {
		sentinel error
		phrase   string
		usedBy   string
	}{
		"conflict": {ErrConflict, "changed on disk", "document-save-issue.ts classifier"},
		// ErrRecreated wraps ErrConflict so the same prompt is offered; the
		// phrase has to survive in the wrapped message too.
		"recreated": {ErrRecreated, "changed on disk", "document-save-issue.ts classifier"},
		"missing":   {ErrMissing, "no longer on disk", "document-save-issue.ts classifier"},
		"readOnly":  {ErrReadOnly, "is read-only", "document-save-issue.ts classifier"},
		"locked":    {ErrLocked, "is open in another program", "document-save-issue.ts classifier"},
		"workspace": {
			ErrWorkspaceMissing,
			"workspace folder is missing",
			"document-save-issue.ts classifier and use-workspace.ts startup reopen",
		},
		"workspaceUnavailable": {
			ErrWorkspaceUnavailable,
			"workspace folder is unavailable",
			"document-save-issue.ts classifier",
		},
		"workspaceReplaced": {
			ErrWorkspaceReplaced,
			"workspace folder was replaced",
			"document-save-issue.ts classifier",
		},
		"openedWorkspaceChanged": {
			ErrOpenedWorkspaceChanged,
			"workspace changed before it could be opened",
			"folder-problem.ts",
		},
		"cancelled": {
			ErrSelectionCancelled,
			"selection cancelled",
			"use-workspace.ts openWorkspace and chooseFinderIcon",
		},
		"parentMissing": {
			ErrParentMissing,
			"parent folder is missing from the workspace",
			"document-save-issue.ts classifier",
		},
		"outsideWorkspace": {
			ErrOutsideWorkspace,
			"is outside the active workspace",
			"external file activation",
		},
		// entryRefusal produces this for a path component that has gone. The
		// classifier keys on it to tell a missing document from a missing parent
		// folder, so it decides which recovery the reader is offered.
		"goneComponent": {
			entryRefusal(os.ErrNotExist, "sub"),
			"is no longer in this workspace",
			"document-save-issue.ts classifier and save-alert.tsx goneFolder",
		},
	}

	for name, term := range contract {
		if !strings.Contains(term.sentinel.Error(), term.phrase) {
			t.Errorf("%s: %q no longer contains %q, which %s matches on",
				name, term.sentinel.Error(), term.phrase, term.usedBy)
		}
	}

	// The other half of the same contract. Above only holds this side to it: the
	// usedBy column names a frontend file and nothing reads it, so the matcher
	// there could be reworded and every test would still pass while the
	// classifier quietly stopped recognising the error. What the reader loses is
	// not the wording but the recovery - a conflict that falls through to
	// generic is reported without "Keep my version" and "Use the version on
	// disk".
	//
	// Presence, not use: this asks whether the phrase is still written somewhere
	// in the shipped sources, which a rewording removes and a rename does not.
	// Checked by rewording every occurrence of one, the way a refactor would, and
	// it fails. Changing a single constant while a sibling literal keeps the same
	// substring does not, and nothing short of reading the TypeScript's meaning
	// would.
	frontend := frontendSources(t)
	for name, term := range contract {
		if !strings.Contains(frontend, term.phrase) {
			t.Errorf("%s: nothing in frontend/src carries %q any more, which %s is supposed to match on",
				name, term.phrase, term.usedBy)
		}
	}

	// Pinned for the reader rather than for a matcher. These used to sit in
	// the table above, under a test named for what the frontend matches on, and
	// the frontend matches on none of them - it composes its own sentence for
	// that situation instead. Nobody had checked, because only this side was ever
	// read. Their wording still matters, because the reader reads it, so it stays
	// held here; what it must not do is claim a matcher that does not exist.
	shownToTheReader := map[string]struct {
		sentinel error
		phrase   string
		shownBy  string
	}{
		"entryUnverified": {
			ErrEntryUnverified,
			"is not what MDWN listed here",
			"a tree mutation the reader is told was refused",
		},
		"openedFileChanged": {
			ErrOpenedFileChanged,
			"changed before the file could be opened",
			"a file handed over by Finder",
		},
	}
	for name, term := range shownToTheReader {
		if !strings.Contains(term.sentinel.Error(), term.phrase) {
			t.Errorf("%s: %q no longer contains %q, which the reader reads after %s",
				name, term.sentinel.Error(), term.phrase, term.shownBy)
		}
		if strings.Contains(frontend, term.phrase) {
			t.Errorf("%s: frontend/src now carries %q - if something matches on it, move it into the table above",
				name, term.phrase)
		}
	}
}

// Test files are left out deliberately: one of them naming a phrase while
// mocking the backend away would answer for a matcher that is no longer there.
func frontendSources(t *testing.T) string {
	t.Helper()
	var all strings.Builder
	root := filepath.Join("..", "..", "frontend", "src")
	err := filepath.Walk(root, func(path string, info os.FileInfo, err error) error {
		if err != nil || info.IsDir() {
			return err
		}
		if !strings.HasSuffix(path, ".ts") && !strings.HasSuffix(path, ".tsx") {
			return nil
		}
		if strings.Contains(path, ".test.") || strings.Contains(path, "test-support") {
			return nil
		}
		body, readErr := os.ReadFile(path)
		if readErr != nil {
			return readErr
		}
		all.Write(body)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return all.String()
}

func TestSavePreservesTypedParentMissingRefusal(t *testing.T) {
	root := resolvedTempDir(t)
	sub := filepath.Join(root, "sub")
	if err := os.Mkdir(sub, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(sub, "note.md")
	if err := os.WriteFile(path, []byte("# note\n"), 0o644); err != nil {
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
	if err = os.RemoveAll(sub); err != nil {
		t.Fatal(err)
	}

	_, err = service.Save(path, "changed\n", document.Version, document.Identity)
	if !errors.Is(err, ErrParentMissing) {
		t.Fatalf("Save erased the typed parent refusal: %v", err)
	}
	want := `"sub" ` + ErrParentMissing.Error()
	if err.Error() != want {
		t.Fatalf("Save parent contract = %q, want %q", err, want)
	}
	for _, want := range []string{ErrParentMissing.Error(), `"sub"`} {
		if !strings.Contains(err.Error(), want) {
			t.Fatalf("Save refusal %q does not contain %q", err, want)
		}
	}
	if strings.Contains(err.Error(), root) || strings.Contains(err.Error(), "cannot be written here") {
		t.Fatalf("Save replaced or leaked the safe parent refusal: %v", err)
	}
}

func TestSaveSanitizerPreservesSafeLocationSentinels(t *testing.T) {
	path := filepath.Join(string(filepath.Separator), "private", "notes", "sub", "note.md")
	for name, failure := range map[string]error{
		"parent":      parentMissingRefusal("sub"),
		"unavailable": fmt.Errorf("%w: %q", ErrWorkspaceUnavailable, "notes"),
		"replaced":    fmt.Errorf("%w: %q", ErrWorkspaceReplaced, "notes"),
	} {
		got := sanitizedSaveError(failure, path)
		if !errors.Is(got, failure) && got.Error() != failure.Error() {
			t.Errorf("%s: sanitizer replaced typed location failure: %v", name, got)
		}
		if got.Error() != failure.Error() {
			t.Errorf("%s: sanitizer changed safe refusal %q to %q", name, failure, got)
		}
		if strings.Contains(got.Error(), filepath.Dir(path)) {
			t.Errorf("%s: sanitizer leaked an absolute path: %v", name, got)
		}
	}
}

// The classifier does not search these messages, it compares them: it takes what
// follows the quoted name and tests it for equality (document-save-issue.ts,
// classifyDocumentSaveFailure). The table above pins each phrase as a substring,
// which is weaker than what the other side needs - appending anything to one of
// these sentinels would keep that check green while the comparison stops matching,
// and the reader would silently lose the recovery it decides on. A missing
// document, for one, is how "Your edit is the only copy left" is offered.
func TestSentinelsTheFrontendComparesForEquality(t *testing.T) {
	exact := map[string]struct {
		sentinel error
		text     string
		decides  string
	}{
		"missing":       {ErrMissing, "is no longer on disk", "the offer to write the edit back"},
		"readOnly":      {ErrReadOnly, "is read-only", "the read-only note and its retry"},
		"parentMissing": {ErrParentMissing, "parent folder is missing from the workspace", "which folder is named as missing"},
		// Alone, or followed by a colon and the quoted name of the program.
		"locked": {ErrLocked, "is open in another program", "the locked note"},
		// Compared with startsWith, then the remainder is read as an optional
		// detail after a colon - so the text up to that point is fixed too.
		"conflict": {ErrConflict, "changed on disk since it was opened", "the conflict prompt"},
	}

	for name, term := range exact {
		if term.sentinel.Error() != term.text {
			t.Errorf("%s: sentinel reads %q but the classifier compares it with %q, which decides %s",
				name, term.sentinel.Error(), term.text, term.decides)
		}
	}
}

// entryRefusal composes the whole message rather than carrying a sentinel, and the
// classifier compares that composition the same way - it is what tells a missing
// document apart from a missing parent folder.
func TestGoneComponentRefusalIsComparedWhole(t *testing.T) {
	const expected = `"sub" is no longer in this workspace`

	if got := entryRefusal(os.ErrNotExist, "sub").Error(); got != expected {
		t.Errorf("got %q, want %q - document-save-issue.ts compares this for equality", got, expected)
	}
}
