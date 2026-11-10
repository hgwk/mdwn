//go:build darwin

package workspace

import (
	"errors"
	"os"

	"golang.org/x/sys/unix"
)

func createDirectoryAt(directory *saveDirectory, name string, mode os.FileMode) (inspectedEntry, error) {
	if err := unix.Mkdirat(int(directory.file.Fd()), name, uint32(mode.Perm())); err != nil {
		return inspectedEntry{}, err
	}
	child, err := directory.openChildDirectory(name)
	if err != nil {
		return inspectedEntry{}, errors.Join(err, errMutationApplied)
	}
	defer child.Close()
	created, err := inspectOpenFile(child.file, true)
	if err != nil {
		return inspectedEntry{}, errors.Join(err, errMutationApplied)
	}
	return created, nil
}

func renameEntryAt(
	sourceDirectory *saveDirectory, source string,
	targetDirectory *saveDirectory, target string,
	expected inspectedEntry, caseOnly bool,
) error {
	// renameatx_np cannot condition the rename on an inode. Stable parent handles
	// close root/parent substitution; the checks below detect, but cannot undo, a
	// same-authority source-name swap in the final syscall interval.
	current, err := inspectEntryIdentity(sourceDirectory, source)
	if err != nil {
		return err
	}
	if !sameInspectedEntry(expected, current) {
		return errEntryChangedDuringMutation
	}
	flags := uint32(unix.RENAME_EXCL | unix.RENAME_NOFOLLOW_ANY)
	if caseOnly {
		flags = unix.RENAME_NOFOLLOW_ANY
	}
	if err = unix.RenameatxNp(int(sourceDirectory.file.Fd()), source,
		int(targetDirectory.file.Fd()), target, flags); err != nil {
		return reconcileRenameFailure(sourceDirectory, source, targetDirectory, target, expected, err)
	}
	moved, err := inspectEntryIdentity(targetDirectory, target)
	if err != nil || !sameInspectedEntry(expected, moved) {
		// The rename has happened; a failed check afterwards cannot undo it, so
		// the caller must hear that it was applied, as on Windows.
		return errors.Join(errEntryChangedDuringMutation, errMutationApplied)
	}
	return nil
}
