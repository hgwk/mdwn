//go:build windows

package workspace

import "os"

func lockForSave(_ *os.File) error { return nil }
func unlockForSave(_ *os.File)     {}
