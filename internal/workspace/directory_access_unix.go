//go:build darwin

package workspace

import "golang.org/x/sys/unix"

func platformDirectoryAccess(directory *saveDirectory) error {
	return unix.Faccessat(int(directory.file.Fd()), ".", unix.W_OK|unix.X_OK, unix.AT_EACCESS)
}
