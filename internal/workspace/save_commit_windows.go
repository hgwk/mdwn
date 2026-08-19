//go:build windows

package workspace

import (
	"errors"
	"path/filepath"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

var replaceFileProc = windows.NewLazySystemDLL("kernel32.dll").NewProc("ReplaceFileW")

func commitNewSave(directory *saveDirectory, candidate, target string) error {
	if err := directory.ensureStable(); err != nil {
		return err
	}
	return renameNoReplace(filepath.Join(directory.path, candidate), filepath.Join(directory.path, target))
}

func commitExistingSave(directory *saveDirectory, candidate, target string, validate func(string) error) error {
	if err := directory.ensureStable(); err != nil {
		return err
	}
	backup, err := temporarySaveName()
	if err != nil {
		return err
	}
	targetPath := filepath.Join(directory.path, target)
	candidatePath := filepath.Join(directory.path, candidate)
	backupPath := filepath.Join(directory.path, backup)
	if err = replaceFile(targetPath, candidatePath, backupPath); err != nil {
		return err
	}
	if err = validate(backup); err != nil {
		if rollbackErr := replaceFile(targetPath, backupPath, ""); rollbackErr != nil {
			return errSaveRollback
		}
		return err
	}
	return directory.remove(backup)
}

func replaceFile(target, replacement, backup string) error {
	targetPtr, err := windows.UTF16PtrFromString(target)
	if err != nil {
		return err
	}
	replacementPtr, err := windows.UTF16PtrFromString(replacement)
	if err != nil {
		return err
	}
	var backupPtr *uint16
	if backup != "" {
		backupPtr, err = windows.UTF16PtrFromString(backup)
		if err != nil {
			return err
		}
	}
	result, _, callErr := replaceFileProc.Call(
		uintptr(unsafe.Pointer(targetPtr)),
		uintptr(unsafe.Pointer(replacementPtr)),
		uintptr(unsafe.Pointer(backupPtr)),
		2, 0, 0,
	)
	if result == 0 {
		if callErr != syscall.Errno(0) {
			return callErr
		}
		return errors.New("ReplaceFileW failed")
	}
	return nil
}
