//go:build windows

package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
)

func openStableDirectory(root, relative string) (*saveDirectory, error) {
	path := filepath.Join(root, relative)
	real, err := filepath.EvalSymlinks(path)
	if err != nil {
		return nil, err
	}
	expected, err := filepath.Abs(path)
	if err != nil || !samePath(real, expected) {
		return nil, errors.New("symbolic links are not supported")
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	return &saveDirectory{file: file, path: path}, nil
}

func (d *saveDirectory) openFile(name string, writable bool) (*os.File, error) {
	if err := d.ensureStable(); err != nil {
		return nil, err
	}
	flags := os.O_RDONLY
	if writable {
		flags = os.O_RDWR
	}
	return os.OpenFile(filepath.Join(d.path, name), flags, 0)
}

func (d *saveDirectory) createCandidate() (*os.File, string, error) {
	if err := d.ensureStable(); err != nil {
		return nil, "", err
	}
	for attempts := 0; attempts < 20; attempts++ {
		name, err := temporarySaveName()
		if err != nil {
			return nil, "", err
		}
		file, err := os.OpenFile(filepath.Join(d.path, name), os.O_RDWR|os.O_CREATE|os.O_EXCL, 0o600)
		if errors.Is(err, os.ErrExist) {
			continue
		}
		return file, name, err
	}
	return nil, "", errors.New("cannot allocate a save candidate")
}

func (d *saveDirectory) createFile(name string, mode os.FileMode) (*os.File, error) {
	if err := d.ensureStable(); err != nil {
		return nil, err
	}
	return os.OpenFile(filepath.Join(d.path, name), os.O_WRONLY|os.O_CREATE|os.O_EXCL, mode)
}

func (d *saveDirectory) remove(name string) error {
	if err := d.ensureStable(); err != nil {
		return err
	}
	return os.Remove(filepath.Join(d.path, name))
}
func (d *saveDirectory) sync() error { return nil }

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
	real, err := filepath.EvalSymlinks(d.path)
	if err != nil || !samePath(real, d.path) {
		return errors.New("symbolic links are not supported")
	}
	return nil
}

func samePath(left, right string) bool {
	left, _ = filepath.Abs(left)
	right, _ = filepath.Abs(right)
	return strings.EqualFold(filepath.Clean(left), filepath.Clean(right))
}
