//go:build windows

package workspace

import (
	"os"

	"golang.org/x/sys/windows"
)

func openFileIdentity(file *os.File) (string, bool, error) {
	var info windows.ByHandleFileInformation
	if err := windows.GetFileInformationByHandle(windows.Handle(file.Fd()), &info); err != nil {
		return "", false, err
	}
	fileIndex := uint64(info.FileIndexHigh)<<32 | uint64(info.FileIndexLow)
	isDir := info.FileAttributes&windows.FILE_ATTRIBUTE_DIRECTORY != 0
	entryType := uint64(0)
	if isDir {
		entryType = 1
	}
	return opaqueEntryIdentity("windows", uint64(info.VolumeSerialNumber), fileIndex, entryType), isDir, nil
}
