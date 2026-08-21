//go:build windows

package workspace

import (
	"path/filepath"

	"golang.org/x/sys/windows"
)

func (d *saveDirectory) openChildDirectory(name string) (*saveDirectory, error) {
	if err := d.ensureStable(); err != nil {
		return nil, err
	}
	path := filepath.Join(d.path, name)
	access := uint32(windows.FILE_LIST_DIRECTORY | windows.FILE_READ_ATTRIBUTES | windows.SYNCHRONIZE)
	child, err := openWindowsRelative(d.file, name, access, windows.FILE_OPEN, true)
	if err != nil {
		return nil, err
	}
	if err = verifyWindowsHandle(child, path); err == nil {
		err = d.ensureStable()
	}
	if err != nil {
		child.Close()
		return nil, err
	}
	return &saveDirectory{file: child, path: path}, nil
}
