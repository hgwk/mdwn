//go:build !windows

package workspace

import "os"

func unsupportedScanType(mode os.FileMode) bool { return mode&os.ModeSymlink != 0 }
