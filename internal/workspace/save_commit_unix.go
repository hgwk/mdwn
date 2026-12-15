//go:build darwin || linux

package workspace

import (
	"errors"
	"fmt"
	"os"
	"syscall"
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
