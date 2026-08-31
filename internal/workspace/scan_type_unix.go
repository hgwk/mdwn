//go:build !windows

package workspace

import "os"

func unsupportedScanType(mode os.FileMode) bool { return mode&os.ModeSymlink != 0 }

// Neither a real file nor a real folder. The scan opens every document it lists,
// and opening one of these waits for a writer.
func irregularScanType(mode os.FileMode) bool {
	return mode&os.ModeSymlink == 0 && !mode.IsRegular() && !mode.IsDir()
}
