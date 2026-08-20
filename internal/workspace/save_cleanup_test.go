package workspace

import (
	"errors"
	"strings"
	"testing"
)

func TestSaveCandidateCleanupPreservesUncertainRollbackArtifacts(t *testing.T) {
	cause := errors.New("exchange failed")
	failure := failedSaveRollback(cause)
	if !errors.Is(failure, cause) {
		t.Fatal("the rollback cause was discarded")
	}
	if mayRemoveSaveCandidate(failure) {
		t.Fatal("a failed rollback may leave the original at the candidate name")
	}
	if !mayRemoveSaveCandidate(errors.New("candidate write failed")) {
		t.Fatal("an ordinary pre-commit failure should clean up its candidate")
	}
}

func TestRollbackRefusalNamesTheDocumentWithoutLeakingRecoveryPaths(t *testing.T) {
	path := "/private/reader/workspace/note.md"
	err := sanitizedSaveError(failedSaveRollback(errors.New("exchange "+path+"/.mdwn-save-secret")), path)
	if !errors.Is(err, errSaveRollback) {
		t.Fatalf("rollback sentinel was lost: %v", err)
	}
	if !strings.Contains(err.Error(), "note.md") || !strings.Contains(err.Error(), "recovery files were preserved") {
		t.Fatalf("rollback guidance is not actionable: %v", err)
	}
	if strings.Contains(err.Error(), "/private/") || strings.Contains(err.Error(), ".mdwn-save-") {
		t.Fatalf("rollback refusal leaked a private path: %v", err)
	}
}
