//go:build windows

package workspace

import (
	"errors"
	"os"
	"path/filepath"

	"golang.org/x/sys/windows"
)

func createDirectoryAt(directory *saveDirectory, name string, _ os.FileMode) (inspectedEntry, error) {
	access := uint32(windows.FILE_READ_ATTRIBUTES | windows.FILE_TRAVERSE | windows.SYNCHRONIZE)
	created, err := openWindowsRelative(directory.file, name, access, windows.FILE_CREATE, true)
	if err != nil {
		return inspectedEntry{}, err
	}
	defer created.Close()
	inspected, identityErr := inspectOpenFile(created, true)
	if err = verifyWindowsHandle(created, filepath.Join(directory.path, name)); err != nil {
		return inspected, errors.Join(err, identityErr, errMutationApplied)
	}
	if err = directory.ensureStable(); err != nil {
		return inspected, errors.Join(err, identityErr, errMutationApplied)
	}
	if identityErr != nil {
		return inspectedEntry{}, errors.Join(identityErr, errMutationApplied)
	}
	return inspected, nil
}

func renameEntryAt(
	sourceDirectory *saveDirectory, source string,
	targetDirectory *saveDirectory, target string,
	expected inspectedEntry, caseOnly bool,
) error {
	access := uint32(windows.DELETE | windows.FILE_READ_ATTRIBUTES | windows.SYNCHRONIZE)
	share := uint32(windows.FILE_SHARE_READ | windows.FILE_SHARE_WRITE)
	file, err := openWindowsRelativeShared(
		sourceDirectory.file, source, access, windows.FILE_OPEN, expected.isDir, share,
	)
	if err != nil {
		return err
	}
	defer file.Close()
	opened, err := inspectOpenFile(file, expected.isDir)
	if err != nil || !sameInspectedEntry(expected, opened) {
		return errEntryChangedDuringMutation
	}
	if err = targetDirectory.ensureStable(); err != nil {
		return err
	}
	if err = renameWindowsHandleWithReplace(file, targetDirectory.file, target, caseOnly); err != nil {
		return err
	}
	if err = verifyWindowsHandle(file, filepath.Join(targetDirectory.path, target)); err != nil {
		return errors.Join(err, errMutationApplied)
	}
	moved, err := inspectOpenFile(file, expected.isDir)
	if err != nil || !sameInspectedEntry(expected, moved) {
		return errors.Join(err, errMutationApplied)
	}
	return nil
}
