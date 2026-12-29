//go:build windows

package workspace

import (
	"errors"
	"os"
	"path/filepath"

	"golang.org/x/sys/windows"
)

func inspectEntryIdentity(directory *saveDirectory, name string) (inspectedEntry, error) {
	file, firstErr := openWindowsIdentity(directory, name, false)
	if firstErr != nil {
		if errors.Is(firstErr, errSymbolicLinksUnsupported) {
			return inspectedEntry{}, firstErr
		}
		var directoryErr error
		file, directoryErr = openWindowsIdentity(directory, name, true)
		if directoryErr != nil {
			if errors.Is(firstErr, os.ErrPermission) {
				return inspectedEntry{}, firstErr
			}
			return inspectedEntry{}, directoryErr
		}
	}
	defer file.Close()
	var info windows.ByHandleFileInformation
	if err := windows.GetFileInformationByHandle(windows.Handle(file.Fd()), &info); err != nil {
		return inspectedEntry{}, err
	}
	fileIndex := uint64(info.FileIndexHigh)<<32 | uint64(info.FileIndexLow)
	isDir := info.FileAttributes&windows.FILE_ATTRIBUTE_DIRECTORY != 0
	entryType := uint64(0)
	if isDir {
		entryType = 1
	}
	inspected := inspectedEntry{
		identity: opaqueEntryIdentity("windows", uint64(info.VolumeSerialNumber), fileIndex, entryType),
		isDir:    isDir,
		created:  createdAt(info.CreationTime.Nanoseconds()),
	}
	if !isDir {
		inspected.stamp = documentStamp{
			modified: info.LastWriteTime.Nanoseconds(),
			size:     int64(info.FileSizeHigh)<<32 | int64(info.FileSizeLow),
		}
	}
	return inspected, nil
}

func openWindowsIdentity(directory *saveDirectory, name string, isDir bool) (*os.File, error) {
	file, err := openWindowsRelative(directory.file, name,
		windows.FILE_READ_ATTRIBUTES|windows.SYNCHRONIZE, windows.FILE_OPEN, isDir)
	if err != nil {
		return nil, err
	}
	if err = verifyWindowsHandle(file, filepath.Join(directory.path, name)); err == nil {
		err = directory.ensureStable()
	}
	if err != nil {
		file.Close()
		return nil, err
	}
	return file, nil
}
