//go:build !windows

package workspace

import (
	"errors"
	"os"
	"path/filepath"

	"golang.org/x/sys/unix"
)

func (d *saveDirectory) openChildDirectory(name string) (*saveDirectory, error) {
	fd, err := unix.Openat(int(d.file.Fd()), name,
		unix.O_RDONLY|unix.O_DIRECTORY|unix.O_CLOEXEC|unix.O_NOFOLLOW, 0)
	if err != nil {
		return nil, err
	}
	return &saveDirectory{file: os.NewFile(uintptr(fd), name), path: filepath.Join(d.path, name)}, nil
}

func (d *saveDirectory) ensureStable() error {
	opened, err := d.file.Stat()
	if err != nil {
		return err
	}
	current, err := os.Stat(d.path)
	if err != nil {
		return err
	}
	if !os.SameFile(opened, current) {
		return errors.New("workspace directory changed")
	}
	return nil
}
