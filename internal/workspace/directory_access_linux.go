//go:build linux

package workspace

import (
	"errors"

	"golang.org/x/sys/unix"
)

func platformDirectoryAccess(directory *saveDirectory) error {
	// Faccessat's old-kernel fallback reconstructs mode bits in userspace and
	// cannot honour ACLs. A kernel without faccessat2 leaves capability unknown.
	err := unix.Faccessat2(int(directory.file.Fd()), ".", unix.W_OK|unix.X_OK, unix.AT_EACCESS)
	if errors.Is(err, unix.ENOSYS) || errors.Is(err, unix.EPERM) {
		return unix.ENOSYS
	}
	return err
}
