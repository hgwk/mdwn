//go:build darwin || freebsd || linux

package workspace

import (
	"os"

	"golang.org/x/sys/unix"
)

func openFileIdentity(file *os.File) (string, bool, error) {
	var stat unix.Stat_t
	if err := unix.Fstat(int(file.Fd()), &stat); err != nil {
		return "", false, err
	}
	entryType := uint64(stat.Mode & unix.S_IFMT)
	return opaqueEntryIdentity("unix", uint64(stat.Dev), uint64(stat.Ino), entryType),
		entryType == unix.S_IFDIR, nil
}
