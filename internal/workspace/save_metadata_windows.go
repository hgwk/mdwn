//go:build windows

package workspace

import (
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
	return windows.SetNamedSecurityInfo(destination.Name(), windows.SE_FILE_OBJECT, saveSecurity, owner, group, dacl, nil)
}

func saveMetadataFingerprint(file *os.File) (string, error) {
	descriptor, err := windows.GetSecurityInfo(windows.Handle(file.Fd()), windows.SE_FILE_OBJECT, saveSecurity)
	if err != nil {
		return "", err
	}
	return descriptor.String(), nil
}
