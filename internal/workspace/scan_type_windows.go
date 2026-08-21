//go:build windows

package workspace

import "os"

func unsupportedScanType(mode os.FileMode) bool {
	return mode&(os.ModeSymlink|os.ModeIrregular) != 0
}
