package workspace

import "errors"

var errSaveRollback = errors.New("save rollback failed")
var errPreserveSaveArtifacts = errors.New("preserve save artifacts")

func failedSaveRollback(cause error) error {
	return errors.Join(cause, errSaveRollback, errPreserveSaveArtifacts)
}

func mayRemoveSaveCandidate(err error) bool {
	return !errors.Is(err, errPreserveSaveArtifacts)
}
