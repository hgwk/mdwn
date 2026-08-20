package workspace

import (
	"syscall"
	"testing"
)

func TestWindowsReplaceFailureRecoveryPlan(t *testing.T) {
	unchanged := windowsReplaceFacts{targetExists: true, candidateMatches: true}
	tests := []struct {
		name  string
		code  syscall.Errno
		facts windowsReplaceFacts
		want  windowsReplaceRecovery
	}{
		{"remove refused", windowsErrorUnableToRemoveReplaced, unchanged, windowsCleanupCandidate},
		{"replacement move refused", windowsErrorUnableToMoveReplacement, unchanged, windowsCleanupCandidate},
		{"original moved to backup", windowsErrorReplacementLeftInPlace,
			windowsReplaceFacts{candidateMatches: true, backupExists: true}, windowsRestoreBackup},
		{"original moved and candidate changed", windowsErrorReplacementLeftInPlace,
			windowsReplaceFacts{backupExists: true}, windowsRestoreBackup},
		{"1177 target already reused", windowsErrorReplacementLeftInPlace,
			windowsReplaceFacts{targetExists: true, candidateMatches: true, backupExists: true}, windowsPreserveReplaceArtifacts},
		{"reported failure after replacement", windowsErrorUnableToMoveReplacement,
			windowsReplaceFacts{targetExists: true, targetMatchesCandidate: true, candidateMatches: true}, windowsPreserveReplaceArtifacts},
		{"unknown but verified unchanged", syscall.Errno(9999), unchanged, windowsCleanupCandidate},
		{"unknown candidate identity", syscall.Errno(9999),
			windowsReplaceFacts{targetExists: true}, windowsPreserveReplaceArtifacts},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := planWindowsReplaceRecovery(test.code, test.facts); got != test.want {
				t.Fatalf("got recovery %d, want %d", got, test.want)
			}
		})
	}
}
