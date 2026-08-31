//go:build windows

package workspace

import "os"

func unsupportedScanType(mode os.FileMode) bool {
	return mode&os.ModeSymlink != 0
}

// Neither a real file nor a real folder, counted apart from the links so the
// footer can say which it passed over.
func irregularScanType(mode os.FileMode) bool {
	return mode&os.ModeSymlink == 0 && !mode.IsRegular() && !mode.IsDir()
}
