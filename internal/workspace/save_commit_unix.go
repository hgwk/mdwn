//go:build darwin || linux

package workspace

import (
	"errors"
	"fmt"
	"os"
	"syscall"
)

// ErrVolumeCannotReplace is the volume refusing to exchange two files, which is
// how an existing document is replaced. HFS+ answers the exchange with a plain
// ENOTSUP, so the disk is telling us it can never do this - not that something
// went wrong this time.
//
// Replaced, not saved: measured on an HFS+ image, creating a document there
// works and writing over it does not, because a new one takes the exclusive
// create and only an existing one takes the exchange. Saying "cannot be saved"
// would be wrong about the first and would repeat the banner above it, which
// already says the save failed.
var ErrVolumeCannotReplace = errors.New(
	"its format cannot exchange one file for another, which is how MDWN saves over a document. " +
		"Copy the folder to another disk to edit it there",
)

func commitNewSave(directory *saveDirectory, candidate, target string, _ os.FileInfo) error {
	return renameNoReplaceAt(directory, candidate, target)
}

func commitExistingSave(directory *saveDirectory, candidate, target string, _ os.FileInfo, validate func(string) error) error {
	if err := exchangeSaveFiles(directory, candidate, target); err != nil {
		if errors.Is(err, syscall.ENOTSUP) || errors.Is(err, syscall.EINVAL) {
			return fmt.Errorf("%w", ErrVolumeCannotReplace)
		}
		return err
	}
	if err := validate(candidate); err != nil {
		if rollbackErr := exchangeSaveFiles(directory, candidate, target); rollbackErr != nil {
			return failedSaveRollback(errors.Join(err, rollbackErr))
		}
		return err
	}
	// The target is already the validated new file. Failure to unlink the old
	// inode must not make the caller retry with a stale version and report a
	// conflict; the deferred cleanup gets one more best-effort attempt.
	_ = directory.remove(candidate)
	return nil
}
