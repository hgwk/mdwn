//go:build windows

package workspace

import (
	"errors"
	"os"
	"sync"
	"time"

	"golang.org/x/sys/windows"
)

// Keyed by the file rather than its descriptor: a descriptor number is reused
// after close, so a stale entry could be handed to the wrong file.
var saveOverlaps sync.Map

func lockForSave(file *os.File) error {
	deadline := time.Now().Add(lockWait)
	for {
		overlapped := &windows.Overlapped{}
		err := windows.LockFileEx(
			windows.Handle(file.Fd()),
			windows.LOCKFILE_EXCLUSIVE_LOCK|windows.LOCKFILE_FAIL_IMMEDIATELY,
			0, 1, 0, overlapped,
		)
		if err == nil {
			saveOverlaps.Store(file, overlapped)
			return nil
		}
		if !errors.Is(err, windows.ERROR_LOCK_VIOLATION) && !errors.Is(err, windows.ERROR_IO_PENDING) {
			return err
		}
		if time.Now().After(deadline) {
			return ErrLocked
		}
		time.Sleep(25 * time.Millisecond)
	}
}

func unlockForSave(file *os.File) {
	stored, ok := saveOverlaps.LoadAndDelete(file)
	if !ok {
		return
	}
	_ = windows.UnlockFileEx(windows.Handle(file.Fd()), 0, 1, 0, stored.(*windows.Overlapped))
}
