//go:build darwin || linux

package workspace

import (
	"errors"
	"os"

	"golang.org/x/sys/unix"
)

func platformDirectorySaveCapability(directory *saveDirectory) saveCapability {
	info, err := directory.file.Stat()
	if err != nil {
		return saveCapabilityUnknown
	}
	// Honour an explicit mode mark even for a privileged process, as the file
	// read-only check does. Effective-access below handles ownership and ACLs.
	if info.Mode().Perm()&0o222 == 0 || info.Mode().Perm()&0o111 == 0 {
		return saveCapabilityDenied
	}
	err = platformDirectoryAccess(directory)
	return unixSaveCapability(err)
}

func unixSaveCapability(err error) saveCapability {
	if err == nil {
		return saveCapabilityAllowed
	}
	if errors.Is(err, os.ErrPermission) || errors.Is(err, unix.EROFS) {
		return saveCapabilityDenied
	}
	return saveCapabilityUnknown
}
