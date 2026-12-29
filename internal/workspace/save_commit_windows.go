//go:build windows

package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

var replaceFileProc = windows.NewLazySystemDLL("kernel32.dll").NewProc("ReplaceFileW")

func commitNewSave(directory *saveDirectory, candidate, target string, candidateInfo os.FileInfo) error {
	err := directory.renameNoReplace(candidate, target, candidateInfo)
	if err == nil {
		return nil
	}
	matches, matchErr := directory.entryMatches(candidate, candidateInfo)
	if matchErr != nil || !matches {
		return errors.Join(err, matchErr, errPreserveSaveArtifacts)
	}
	return err
}

// nameForExchange changes nothing here: what a document had goes to a name of
// its own, and never to the candidate's.
func nameForExchange(_ *saveDirectory, candidate, _ string) (string, error) { return candidate, nil }

func commitExistingSave(
	directory *saveDirectory,
	candidate, target string,
	candidateInfo os.FileInfo,
	validate func(string) error,
) error {
	if err := directory.ensureStable(); err != nil {
		return err
	}
	matches, err := directory.entryMatches(candidate, candidateInfo)
	if err != nil || !matches {
		return errors.Join(err, errors.New("save candidate changed before commit"), errPreserveSaveArtifacts)
	}
	backup := temporarySaveName()
	targetPath := filepath.Join(directory.path, target)
	candidatePath := filepath.Join(directory.path, candidate)
	backupPath := filepath.Join(directory.path, backup)
	if err = replaceFile(targetPath, candidatePath, backupPath); err != nil {
		return recoverWindowsReplaceFailure(directory, candidate, target, backup, candidateInfo, err)
	}
	targetMatches, identityErr := directory.entryMatches(target, candidateInfo)
	if identityErr != nil || !targetMatches {
		err = errors.Join(identityErr, errors.New("save target changed during commit"))
	} else {
		err = validate(backup)
	}
	if err != nil {
		preserveCandidate, rollbackErr := rollbackWindowsReplacement(
			directory, candidate, target, backup, candidateInfo,
		)
		if rollbackErr != nil {
			return failedSaveRollback(errors.Join(err, rollbackErr))
		}
		if preserveCandidate {
			return errors.Join(err, errPreserveSaveArtifacts)
		}
		return err
	}
	// The new target is already validated. Backup cleanup is best effort; making
	// the frontend retry a completed save would only manufacture a conflict.
	_ = directory.remove(backup)
	return nil
}

func recoverWindowsReplaceFailure(
	directory *saveDirectory,
	candidate, target, backup string,
	candidateInfo os.FileInfo,
	replaceErr error,
) error {
	candidateMatches, candidateErr := directory.entryMatches(candidate, candidateInfo)
	targetInfo, targetExists, targetErr := directory.entryInfo(target)
	backupInfo, backupExists, backupErr := directory.entryInfo(backup)
	if candidateErr != nil || targetErr != nil || backupErr != nil {
		return failedSaveRollback(errors.Join(replaceErr, candidateErr, targetErr, backupErr))
	}
	var code syscall.Errno
	_ = errors.As(replaceErr, &code)
	action := planWindowsReplaceRecovery(code, windowsReplaceFacts{
		targetExists:           targetExists,
		targetMatchesCandidate: targetExists && os.SameFile(targetInfo, candidateInfo),
		candidateMatches:       candidateMatches,
		backupExists:           backupExists,
	})
	switch action {
	case windowsCleanupCandidate:
		return replaceErr
	case windowsRestoreBackup:
		if err := directory.renameNoReplace(backup, target, backupInfo); err != nil {
			return failedSaveRollback(errors.Join(replaceErr, err))
		}
		if !candidateMatches {
			return failedSaveRollback(replaceErr)
		}
		return replaceErr
	default:
		return failedSaveRollback(replaceErr)
	}
}

func rollbackWindowsReplacement(
	directory *saveDirectory,
	candidate, target, backup string,
	candidateInfo os.FileInfo,
) (bool, error) {
	targetInfo, targetExists, err := directory.entryInfo(target)
	if err != nil || !targetExists {
		return true, errors.Join(err, errors.New("replacement target is missing"))
	}
	backupInfo, backupExists, err := directory.entryInfo(backup)
	if err != nil || !backupExists {
		return true, errors.Join(err, errors.New("save backup is missing"))
	}
	_, candidateExists, err := directory.entryInfo(candidate)
	if err != nil {
		return true, err
	}
	rollbackCopy := candidate
	if candidateExists {
		rollbackCopy = temporarySaveName()
	}
	if err = directory.renameNoReplace(target, rollbackCopy, targetInfo); err != nil {
		return true, err
	}
	if err = directory.renameNoReplace(backup, target, backupInfo); err != nil {
		// Put the just-displaced replacement back if restoring the original
		// failed. Both files stay named and recoverable even if this also fails.
		restoreErr := directory.renameNoReplace(rollbackCopy, target, targetInfo)
		return true, errors.Join(err, restoreErr)
	}
	restored, restoreErr := directory.entryMatches(target, backupInfo)
	rolledBack, candidateErr := directory.entryMatches(rollbackCopy, targetInfo)
	if restoreErr != nil || candidateErr != nil || !restored || !rolledBack {
		return true, errors.Join(restoreErr, candidateErr, errors.New("rollback identity check failed"))
	}
	targetWasCandidate := os.SameFile(targetInfo, candidateInfo)
	if rollbackCopy != candidate && targetWasCandidate {
		_ = directory.remove(rollbackCopy)
	}
	return candidateExists || !targetWasCandidate, nil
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
