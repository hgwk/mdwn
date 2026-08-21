//go:build windows

package workspace

import (
	"errors"
	"os"

	"golang.org/x/sys/windows"
)

func platformReadOnly(file *os.File) bool {
	var info windows.ByHandleFileInformation
	if err := windows.GetFileInformationByHandle(windows.Handle(file.Fd()), &info); err != nil {
		return false
	}
	return info.FileAttributes&windows.FILE_ATTRIBUTE_READONLY != 0
}

const windowsFileAddFile = 0x00000002
const windowsDocumentSaveAccess = windows.FILE_GENERIC_READ | windows.FILE_GENERIC_WRITE | windows.DELETE

func openDocumentForSave(directory *saveDirectory, name string) (*os.File, error) {
	// ReplaceFileW opens the target with DELETE in addition to read/write access.
	// Asking for the same rights catches a target ACL denial without modifying it.
	return directory.openFileWithAccess(name, windowsDocumentSaveAccess)
}

func platformDirectorySaveCapability(directory *saveDirectory) saveCapability {
	// FILE_ADD_FILE is the directory right NtCreateFile checks when Save creates
	// its candidate. Opening another handle with that right performs the ACL and
	// read-only-volume check without changing the directory. WRITE_DAC on the new
	// child cannot be predicted from a parent handle, so an allowed result means
	// only that no definite directory denial was found.
	probe, err := openWindowsAbsoluteWithAccess(directory.path,
		windowsFileAddFile|windows.FILE_TRAVERSE, true)
	if err != nil {
		return windowsSaveCapability(err)
	}
	defer probe.Close()

	opened, err := probe.Stat()
	if err != nil {
		return saveCapabilityUnknown
	}
	stable, err := directory.file.Stat()
	if err != nil || !os.SameFile(opened, stable) {
		return saveCapabilityUnknown
	}
	return saveCapabilityAllowed
}

func windowsSaveCapability(err error) saveCapability {
	if err == nil {
		return saveCapabilityAllowed
	}
	if errors.Is(err, os.ErrPermission) || errors.Is(err, windows.ERROR_WRITE_PROTECT) ||
		errors.Is(err, windows.ERROR_PRIVILEGE_NOT_HELD) {
		return saveCapabilityDenied
	}
	return saveCapabilityUnknown
}
