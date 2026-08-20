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
		"openedFileChanged": {
			ErrOpenedFileChanged,
			"changed before the file could be opened",
			"external file activation",
		},
		"openedWorkspaceChanged": {
			ErrOpenedWorkspaceChanged,
			"workspace changed before it could be opened",
			"folder picker activation",
		},
		"entryUnverified": {
			ErrEntryUnverified,
			"is not what MDWN listed here",
			"tree entry mutation guard",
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
