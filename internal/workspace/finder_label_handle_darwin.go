//go:build darwin

package workspace

import (
	"encoding/binary"
	"os"

	"golang.org/x/sys/unix"
)

func finderLabelFromFile(file *os.File) int {
	var finderInfo [32]byte
	size, err := unix.Fgetxattr(int(file.Fd()), "com.apple.FinderInfo", finderInfo[:])
	if err != nil || size < 10 {
		return 0
	}
	flags := binary.BigEndian.Uint16(finderInfo[8:10])
	return int((flags & 0x000e) >> 1)
}
