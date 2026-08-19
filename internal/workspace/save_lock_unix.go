//go:build !windows

package workspace

import (
	"errors"
	"os"
	"time"

	"golang.org/x/sys/unix"
)

func lockForSave(file *os.File) error {
	deadline := time.Now().Add(lockWait)
	for {
		err := unix.Flock(int(file.Fd()), unix.LOCK_EX|unix.LOCK_NB)
		if err == nil {
			return nil
		}
		if !errors.Is(err, unix.EWOULDBLOCK) {
			return err
		}
		if time.Now().After(deadline) {
			return ErrLocked
		}
		time.Sleep(25 * time.Millisecond)
	}
}

func unlockForSave(file *os.File) {
	_ = unix.Flock(int(file.Fd()), unix.LOCK_UN)
}
