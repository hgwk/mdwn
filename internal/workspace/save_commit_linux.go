//go:build linux

package workspace

import "golang.org/x/sys/unix"

func exchangeSaveFiles(directory *saveDirectory, left, right string) error {
	fd := int(directory.file.Fd())
	return unix.Renameat2(fd, left, fd, right, unix.RENAME_EXCHANGE)
}

func renameNoReplaceAt(directory *saveDirectory, source, destination string) error {
	fd := int(directory.file.Fd())
	return unix.Renameat2(fd, source, fd, destination, unix.RENAME_NOREPLACE)
}
