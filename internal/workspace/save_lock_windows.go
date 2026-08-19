//go:build windows

package workspace

import (
	"os"
	"sync"

	"golang.org/x/sys/windows"
)

var saveOverlaps sync.Map

func lockForSave(file *os.File) error {
	overlapped := &windows.Overlapped{}
	err := windows.LockFileEx(windows.Handle(file.Fd()), windows.LOCKFILE_EXCLUSIVE_LOCK, 0, 1, 0, overlapped)
	if err == nil {
		saveOverlaps.Store(file.Fd(), overlapped)
	}
	return err
}

func unlockForSave(file *os.File) {
	stored, ok := saveOverlaps.LoadAndDelete(file.Fd())
	if !ok {
		return
	}
	_ = windows.UnlockFileEx(windows.Handle(file.Fd()), 0, 1, 0, stored.(*windows.Overlapped))
}
