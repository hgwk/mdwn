//go:build darwin || linux

package workspace

import (
	"errors"
	"fmt"
	"os"
	"syscall"

	"golang.org/x/sys/unix"
)

func commitNewSave(directory *saveDirectory, candidate, target string, _ os.FileInfo) error {
	return renameNoReplaceAt(directory, candidate, target)
}

// nameForExchange gives a candidate that is whole the name it is exchanged
// under, and returns the one it has.
func nameForExchange(directory *saveDirectory, candidate, name string) (string, error) {
	fd := int(directory.file.Fd())
	if err := unix.Renameat(fd, candidate, fd, name); err != nil {
		return candidate, err
	}
	return name, nil
}

func commitExistingSave(directory *saveDirectory, candidate, target string, candidateInfo os.FileInfo, validate func(string) error) error {
	if err := exchangeSaveFiles(directory, candidate, target); err != nil {
		if errors.Is(err, syscall.ENOTSUP) || errors.Is(err, syscall.EINVAL) {
			return fmt.Errorf("%w", ErrVolumeCannotReplace)
		}
		return err
	}
	displaced, _ := infoAt(directory, candidate)
	if err := validate(candidate); err != nil {
		if rollbackErr := putBack(directory, candidate, target, candidateInfo, displaced); rollbackErr != nil {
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

// putBack undoes the exchange, after which the candidate's name may be removed.
// Another program can have written the document again since, and the exchange
// then takes that text away from it instead of the save's: it goes back, over
// the one it was written after.
func putBack(directory *saveDirectory, candidate, target string, ours, displaced os.FileInfo) error {
	for _, removable := range []os.FileInfo{ours, displaced} {
		if err := exchangeSaveFiles(directory, candidate, target); err != nil {
			return err
		}
		taken, err := infoAt(directory, candidate)
		if err != nil {
			return err
		}
		if removable != nil && os.SameFile(taken, removable) {
			return nil
		}
	}
	return errors.New("the document kept changing while it was put back")
}

func infoAt(directory *saveDirectory, name string) (os.FileInfo, error) {
	file, err := directory.openFile(name, false)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	return file.Stat()
}
