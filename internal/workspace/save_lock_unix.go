//go:build !windows

package workspace

import (
	"os"

	"golang.org/x/sys/unix"
)

func lockForSave(file *os.File) error {
	return unix.Flock(int(file.Fd()), unix.LOCK_EX)
}

func unlockForSave(file *os.File) {
	_ = unix.Flock(int(file.Fd()), unix.LOCK_UN)
}
