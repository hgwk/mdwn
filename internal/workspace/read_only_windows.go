//go:build windows

package workspace

import (
	"os"

	"golang.org/x/sys/windows"
)

func platformReadOnly(file *os.File) bool {
	var info windows.ByHandleFileInformation
	if err := windows.GetFileInformationByHandle(windows.Handle(file.Fd()), &info); err != nil {
		return false
	}
	return info.FileAttributes&windows.FILE_ATTRIBUTE_READONLY != 0
}
