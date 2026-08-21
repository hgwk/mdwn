//go:build windows

package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"unsafe"

	"golang.org/x/sys/windows"
)

type windowsFileRenameInformation struct {
	replaceIfExists uint32
	rootDirectory   windows.Handle
	fileNameLength  uint32
	fileName        [1]uint16
}

func (d *saveDirectory) renameNoReplace(source, target string, expected os.FileInfo) error {
	if filepath.Base(target) != target || target == "." || target == ".." {
		return errors.New("invalid rename target")
	}
	if err := d.ensureStable(); err != nil {
		return err
	}
	file, err := openWindowsRelative(d.file, source, windows.DELETE|windows.SYNCHRONIZE,
		windows.FILE_OPEN, false)
	if err != nil {
		return err
	}
	defer file.Close()
	if err = verifyWindowsHandle(file, filepath.Join(d.path, source)); err != nil {
		return err
	}
	info, err := file.Stat()
	if err != nil {
		return err
	}
	if expected != nil && !os.SameFile(info, expected) {
		return errors.New("save candidate changed before commit")
	}
	if err = renameWindowsHandle(file, d.file, target); err != nil {
		return err
	}
	return verifyWindowsHandle(file, filepath.Join(d.path, target))
}

func renameWindowsHandle(file, directory *os.File, target string) error {
	return renameWindowsHandleWithReplace(file, directory, target, false)
}

func renameWindowsHandleWithReplace(file, directory *os.File, target string, replace bool) error {
	name, err := windows.UTF16FromString(target)
	if err != nil {
		return err
	}
	nameBytes := (len(name) - 1) * 2
	var layout windowsFileRenameInformation
	bufferSize := int(unsafe.Offsetof(layout.fileName)) + nameBytes
	if minimum := int(unsafe.Sizeof(layout)); bufferSize < minimum {
		bufferSize = minimum
	}
	buffer := make([]byte, bufferSize)
	info := (*windowsFileRenameInformation)(unsafe.Pointer(&buffer[0]))
	if replace {
		info.replaceIfExists = 1
	}
	info.rootDirectory = windows.Handle(directory.Fd())
	info.fileNameLength = uint32(nameBytes)
	destination := unsafe.Slice(&info.fileName[0], len(name)-1)
	copy(destination, name[:len(name)-1])
	var status windows.IO_STATUS_BLOCK
	err = windows.NtSetInformationFile(windows.Handle(file.Fd()), &status, &buffer[0],
		uint32(len(buffer)), windows.FileRenameInformation)
	return windowsNTError(err)
}

func (d *saveDirectory) entryInfo(name string) (os.FileInfo, bool, error) {
	file, err := d.openFile(name, false)
	if errors.Is(err, os.ErrNotExist) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	defer file.Close()
	info, err := file.Stat()
	return info, err == nil, err
}

func (d *saveDirectory) entryMatches(name string, expected os.FileInfo) (bool, error) {
	info, exists, err := d.entryInfo(name)
	return exists && os.SameFile(info, expected), err
}
