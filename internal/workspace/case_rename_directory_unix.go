//go:build darwin

package workspace

import (
	"os"

	"golang.org/x/sys/unix"
)

func directoryContainsExactName(directory *saveDirectory, name string) (bool, error) {
	fd, err := unix.Dup(int(directory.file.Fd()))
	if err != nil {
		return false, err
	}
	duplicate := os.NewFile(uintptr(fd), directory.path)
	defer duplicate.Close()
	entries, err := duplicate.ReadDir(-1)
	if err != nil {
		return false, err
	}
	for _, entry := range entries {
		if entry.Name() == name {
			return true, nil
		}
	}
	return false, nil
}
