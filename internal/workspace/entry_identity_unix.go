//go:build darwin || linux

package workspace

import (
	"errors"

	"golang.org/x/sys/unix"
)

func inspectEntryIdentity(directory *saveDirectory, name string) (inspectedEntry, error) {
	var stat unix.Stat_t
	if err := unix.Fstatat(int(directory.file.Fd()), name, &stat, unix.AT_SYMLINK_NOFOLLOW); err != nil {
		return inspectedEntry{}, err
	}
	entryType := uint64(stat.Mode & unix.S_IFMT)
	if entryType == unix.S_IFLNK {
		return inspectedEntry{}, errors.New("symbolic links are not supported")
	}
	return inspectedEntry{
		identity: opaqueEntryIdentity("unix", uint64(stat.Dev), uint64(stat.Ino), entryType),
		isDir:    entryType == unix.S_IFDIR,
	}, nil
}
