//go:build !windows

package workspace

import (
	"os"
	"syscall"
)

func copySaveOwnership(source, destination *os.File) error {
	info, err := source.Stat()
	if err != nil {
		return err
	}
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok {
		return nil
	}
	return destination.Chown(int(stat.Uid), int(stat.Gid))
}
