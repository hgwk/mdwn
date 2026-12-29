//go:build darwin

package workspace

import "golang.org/x/sys/unix"

// onlyInTheCloud says whether a document is listed here while a cloud drive still
// has to download what it holds. It asks without opening the document, and so without starting
// its download.
func onlyInTheCloud(directory *saveDirectory, name string) bool {
	var found unix.Stat_t
	err := unix.Fstatat(int(directory.file.Fd()), name, &found, unix.AT_SYMLINK_NOFOLLOW)
	return err == nil && found.Flags&unix.SF_DATALESS != 0
}
