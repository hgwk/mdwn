//go:build !windows

package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/unix"
)

func openStableDirectory(root, relative string) (*saveDirectory, error) {
	return openStableDirectoryAtIdentity(root, relative, nil)
}

func openStableDirectoryAtIdentity(root, relative string, expected os.FileInfo) (*saveDirectory, error) {
	rootFD, err := unix.Open(root, unix.O_RDONLY|unix.O_DIRECTORY|unix.O_CLOEXEC|unix.O_NOFOLLOW, 0)
	if err != nil {
		return nil, err
	}
	current := os.NewFile(uintptr(rootFD), root)
	if expected != nil {
		opened, statErr := current.Stat()
		if statErr != nil {
			current.Close()
			return nil, statErr
		}
		if !os.SameFile(expected, opened) {
			current.Close()
			return nil, errWorkspaceRootChanged
		}
	}
	for _, part := range strings.Split(filepath.Clean(relative), string(filepath.Separator)) {
		if part == "." || part == "" {
			continue
		}
		nextFD, openErr := unix.Openat(int(current.Fd()), part, unix.O_RDONLY|unix.O_DIRECTORY|unix.O_CLOEXEC|unix.O_NOFOLLOW, 0)
		if openErr != nil {
			current.Close()
			return nil, &stableDirectoryOpenError{component: part, cause: openErr}
		}
		current.Close()
		current = os.NewFile(uintptr(nextFD), part)
	}
	return &saveDirectory{file: current, path: filepath.Join(root, relative)}, nil
}

func (d *saveDirectory) openFile(name string, writable bool) (*os.File, error) {
	flags := unix.O_RDONLY | unix.O_CLOEXEC | unix.O_NOFOLLOW
	if writable {
		flags = unix.O_RDWR | unix.O_CLOEXEC | unix.O_NOFOLLOW
	}
	fd, err := unix.Openat(int(d.file.Fd()), name, flags, 0)
	if err != nil {
		return nil, err
	}
	return os.NewFile(uintptr(fd), name), nil
}

func (d *saveDirectory) createCandidate(_ bool) (*os.File, string, error) {
	for attempts := 0; attempts < 20; attempts++ {
		name, err := temporarySaveName()
		if err != nil {
			return nil, "", err
		}
		fd, err := unix.Openat(int(d.file.Fd()), name, unix.O_RDWR|unix.O_CREAT|unix.O_EXCL|unix.O_CLOEXEC|unix.O_NOFOLLOW, 0o600)
		if errors.Is(err, os.ErrExist) {
			continue
		}
		if err != nil {
			return nil, "", err
		}
		return os.NewFile(uintptr(fd), name), name, nil
	}
	return nil, "", errors.New("cannot allocate a save candidate")
}

func (d *saveDirectory) createFile(name string, mode os.FileMode) (*os.File, error) {
	fd, err := unix.Openat(int(d.file.Fd()), name, unix.O_WRONLY|unix.O_CREAT|unix.O_EXCL|unix.O_CLOEXEC|unix.O_NOFOLLOW, uint32(mode.Perm()))
	if err != nil {
		return nil, err
	}
	return os.NewFile(uintptr(fd), name), nil
}

func (d *saveDirectory) remove(name string) error {
	return unix.Unlinkat(int(d.file.Fd()), name, 0)
}

func (d *saveDirectory) sync() error { return d.file.Sync() }
