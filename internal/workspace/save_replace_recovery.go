package workspace

import "syscall"

const (
	windowsErrorUnableToRemoveReplaced  syscall.Errno = 1175
	windowsErrorUnableToMoveReplacement syscall.Errno = 1176
	windowsErrorReplacementLeftInPlace  syscall.Errno = 1177
)

type windowsReplaceFacts struct {
	targetExists           bool
	targetMatchesCandidate bool
	candidateMatches       bool
	backupExists           bool
}

type windowsReplaceRecovery uint8

const (
	windowsPreserveReplaceArtifacts windowsReplaceRecovery = iota
	windowsCleanupCandidate
	windowsRestoreBackup
)

// planWindowsReplaceRecovery turns ReplaceFileW's documented partial states
// into a cleanup contract. It is intentionally pure so every failure code can
// be fault-injected on non-Windows CI as well.
func planWindowsReplaceRecovery(code syscall.Errno, facts windowsReplaceFacts) windowsReplaceRecovery {
	if code == windowsErrorReplacementLeftInPlace {
		if !facts.targetExists && facts.backupExists {
			return windowsRestoreBackup
		}
		return windowsPreserveReplaceArtifacts
	}
	if facts.targetExists && !facts.targetMatchesCandidate && facts.candidateMatches && !facts.backupExists {
		return windowsCleanupCandidate
	}
	return windowsPreserveReplaceArtifacts
}
