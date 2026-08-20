//go:build windows

package workspace

import (
	"errors"
	"os"

	"golang.org/x/sys/windows"
)

const saveSecurity = windows.OWNER_SECURITY_INFORMATION | windows.GROUP_SECURITY_INFORMATION | windows.DACL_SECURITY_INFORMATION

func copySaveMetadata(source, destination *os.File) error {
	descriptor, err := windows.GetSecurityInfo(windows.Handle(source.Fd()), windows.SE_FILE_OBJECT, saveSecurity)
	if err != nil {
		return err
	}
	owner, _, err := descriptor.Owner()
	if err != nil {
		return err
	}
	group, _, err := descriptor.Group()
	if err != nil {
		return err
	}
	dacl, _, err := descriptor.DACL()
	if err != nil {
		return err
	}
	if err = windows.SetSecurityInfo(windows.Handle(destination.Fd()), windows.SE_FILE_OBJECT,
		windows.DACL_SECURITY_INFORMATION, nil, nil, dacl, nil); err != nil {
		return err
	}
	// A shared document may be writable without granting WRITE_OWNER. Preserve
	// ownership when the handle allows it, but do not reject the content save for
	// the same best-effort ownership field that Unix also tolerates.
	err = windows.SetSecurityInfo(windows.Handle(destination.Fd()), windows.SE_FILE_OBJECT,
		windows.OWNER_SECURITY_INFORMATION|windows.GROUP_SECURITY_INFORMATION, owner, group, nil, nil)
	if tolerableWindowsOwnershipError(err) {
		return nil
	}
	return err
}

func tolerableWindowsOwnershipError(err error) bool {
	return errors.Is(err, os.ErrPermission)
}

func saveMetadataFingerprint(file *os.File) (string, error) {
	descriptor, err := windows.GetSecurityInfo(windows.Handle(file.Fd()), windows.SE_FILE_OBJECT, saveSecurity)
	if err != nil {
		return "", err
	}
	return descriptor.String(), nil
}
