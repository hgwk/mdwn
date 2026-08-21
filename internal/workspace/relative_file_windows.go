//go:build windows

package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"unsafe"

	"golang.org/x/sys/windows"
)

func openWindowsRelative(parent *os.File, name string, access, disposition uint32, directory bool) (*os.File, error) {
	share := uint32(windowsShareAll)
	if directory {
		share = windowsShareStableDirectory
	}
	return openWindowsRelativeShared(parent, name, access, disposition, directory, share)
}

func openWindowsRelativeShared(
	parent *os.File, name string, access, disposition uint32, directory bool, share uint32,
) (*os.File, error) {
	if filepath.Base(name) != name || name == "." || name == ".." {
		return nil, errors.New("invalid item name")
	}
	objectName, err := windows.NewNTUnicodeString(name)
	if err != nil {
		return nil, err
	}
	attributes := &windows.OBJECT_ATTRIBUTES{
		RootDirectory: windows.Handle(parent.Fd()), ObjectName: objectName,
		Attributes: windows.OBJ_CASE_INSENSITIVE,
	}
	attributes.Length = uint32(unsafe.Sizeof(*attributes))
	options := uint32(windows.FILE_OPEN_REPARSE_POINT | windows.FILE_SYNCHRONOUS_IO_NONALERT)
	if directory {
		options |= windows.FILE_DIRECTORY_FILE
	} else {
		options |= windows.FILE_NON_DIRECTORY_FILE
	}
	var handle windows.Handle
	var status windows.IO_STATUS_BLOCK
	err = windows.NtCreateFile(&handle, access, attributes, &status, nil, windows.FILE_ATTRIBUTE_NORMAL,
		share, disposition, options, 0, 0)
	if err != nil {
		return nil, windowsNTError(err)
	}
	return os.NewFile(uintptr(handle), name), nil
}
