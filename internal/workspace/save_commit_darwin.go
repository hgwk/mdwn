//go:build darwin

package workspace

import "golang.org/x/sys/unix"

func exchangeSaveFiles(directory *saveDirectory, left, right string) error {
	fd := int(directory.file.Fd())
	return unix.RenameatxNp(fd, left, fd, right, unix.RENAME_SWAP)
}

func renameNoReplaceAt(directory *saveDirectory, source, destination string) error {
	fd := int(directory.file.Fd())
	return unix.RenameatxNp(fd, source, fd, destination, unix.RENAME_EXCL)
}
