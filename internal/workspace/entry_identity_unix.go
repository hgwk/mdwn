//go:build darwin || freebsd || linux

package workspace

import "golang.org/x/sys/unix"

func inspectEntryIdentity(directory *saveDirectory, name string) (inspectedEntry, error) {
	var stat unix.Stat_t
	if err := unix.Fstatat(int(directory.file.Fd()), name, &stat, unix.AT_SYMLINK_NOFOLLOW); err != nil {
		return inspectedEntry{}, err
	}
	entryType := uint64(stat.Mode & unix.S_IFMT)
	if entryType == unix.S_IFLNK {
		return inspectedEntry{}, errSymbolicLinksUnsupported
	}
	inspected := inspectedEntry{
		identity: opaqueEntryIdentity("unix", uint64(stat.Dev), uint64(stat.Ino), entryType),
		isDir:    entryType == unix.S_IFDIR,
		created:  statCreated(&stat),
	}
	if !inspected.isDir {
		inspected.stamp = documentStamp{modified: stat.Mtim.Nano(), size: stat.Size}
	}
	return inspected, nil
}
