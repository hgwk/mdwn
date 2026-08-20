package workspace

import (
	"os"
	"strings"
	"testing"
)

// The frontend recognises these refusals by matching substrings of the message
// that crosses the Wails bridge - see the predicates at the top of
// frontend/src/hooks/use-document-sessions.ts and the startup handler in
// frontend/src/hooks/use-workspace.ts. Nothing else connects the two sides, so
// rewording a sentinel silently stops the conflict prompt, the restore offer,
// the read-only note or the forget-this-workspace rule from ever firing.
// Changing a phrase here means changing it there in the same commit.
func TestErrorPhrasesTheFrontendMatchesOn(t *testing.T) {
	contract := map[string]struct {
		sentinel error
		phrase   string
		usedBy   string
	}{
		"conflict": {ErrConflict, "changed on disk", "use-document-sessions.ts isConflict"},
		// ErrRecreated wraps ErrConflict so the same prompt is offered; the
		// phrase has to survive in the wrapped message too.
		"recreated": {ErrRecreated, "changed on disk", "use-document-sessions.ts isConflict"},
		"missing":   {ErrMissing, "no longer on disk", "use-document-sessions.ts isMissing"},
		"readOnly":  {ErrReadOnly, "is read-only", "use-document-sessions.ts isReadOnly"},
		"workspace": {
			ErrWorkspaceMissing,
			"workspace folder is missing",
			"use-workspace.ts startup reopen and save-alert.tsx goneWorkspace",
		},
		"cancelled": {
			ErrSelectionCancelled,
			"selection cancelled",
			"use-workspace.ts openWorkspace and chooseFinderIcon",
		},
		// entryRefusal produces this for a path component that has gone. During
		// a save that component is the document's folder, and the banner turns it
		// into "your edit is the only copy left - recreate the folder to save it"
		// instead of the dead end it used to be.
		"goneComponent": {
			entryRefusal(os.ErrNotExist, "sub"),
			"is no longer in this workspace",
			"save-alert.tsx goneFolder",
		},
	}

	for name, term := range contract {
		if !strings.Contains(term.sentinel.Error(), term.phrase) {
			t.Errorf("%s: %q no longer contains %q, which %s matches on",
				name, term.sentinel.Error(), term.phrase, term.usedBy)
		}
	}
}
