//go:build windows

package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
)

const windowsShareAll = windows.FILE_SHARE_READ | windows.FILE_SHARE_WRITE | windows.FILE_SHARE_DELETE

// ReplaceFileW has no directory-handle-relative form. Holding every directory
// in the path without delete sharing prevents a rename or junction replacement
// from redirecting its absolute paths between validation and commit.
const windowsShareStableDirectory = windows.FILE_SHARE_READ | windows.FILE_SHARE_WRITE

func openStableDirectory(root, relative string) (*saveDirectory, error) {
	current, err := openWindowsAbsolute(root, true)
	if err != nil {
		return nil, err
	}
	guards := make([]*os.File, 0)
	walked := root
	for _, part := range strings.Split(filepath.Clean(relative), string(filepath.Separator)) {
		if part == "." || part == "" {
			continue
		}
		next, openErr := openWindowsRelative(current, part, windows.FILE_GENERIC_READ, windows.FILE_OPEN, true)
		if openErr != nil {
			closeWindowsDirectoryChain(current, guards)
			return nil, openErr
		}
		walked = filepath.Join(walked, part)
		if openErr = verifyWindowsHandle(next, walked); openErr != nil {
			next.Close()
			closeWindowsDirectoryChain(current, guards)
			return nil, openErr
		}
		guards = append(guards, current)
		current = next
	}
	return &saveDirectory{file: current, path: walked, guards: guards}, nil
}

func closeWindowsDirectoryChain(current *os.File, guards []*os.File) {
	_ = current.Close()
	for index := len(guards) - 1; index >= 0; index-- {
		_ = guards[index].Close()
	}
}

func (d *saveDirectory) openFile(name string, writable bool) (*os.File, error) {
	if err := d.ensureStable(); err != nil {
		return nil, err
	}
	access := uint32(windows.FILE_GENERIC_READ)
	if writable {
		access = windows.FILE_GENERIC_READ | windows.FILE_GENERIC_WRITE
	}
	file, err := openWindowsRelative(d.file, name, access, windows.FILE_OPEN, false)
	if err != nil {
		return nil, err
	}
	if err = verifyWindowsHandle(file, filepath.Join(d.path, name)); err == nil {
		err = d.ensureStable()
	}
	if err != nil {
		file.Close()
		return nil, err
	}
	return file, nil
}

func (d *saveDirectory) createCandidate(preserveSecurity bool) (*os.File, string, error) {
	access := uint32(windows.FILE_GENERIC_READ | windows.FILE_GENERIC_WRITE)
	if preserveSecurity {
		access |= windows.WRITE_DAC
	}
	for attempts := 0; attempts < 20; attempts++ {
		name, err := temporarySaveName()
		if err != nil {
			return nil, "", err
		}
		preferredAccess := access
		if preserveSecurity {
			preferredAccess |= windows.WRITE_OWNER
		}
		file, err := d.createExclusiveFile(name, preferredAccess)
		if preserveSecurity && errors.Is(err, os.ErrPermission) {
			// Shared folders can allow create/write/DACL while withholding owner
			// changes. Retry without the optional ownership right.
			file, err = d.createExclusiveFile(name, access)
		}
		if errors.Is(err, os.ErrExist) {
			continue
		}
		return file, name, err
	}
	return nil, "", errors.New("cannot allocate a save candidate")
}

func (d *saveDirectory) createFile(name string, _ os.FileMode) (*os.File, error) {
	return d.createExclusiveFile(name, windows.FILE_GENERIC_READ|windows.FILE_GENERIC_WRITE)
}

func (d *saveDirectory) createExclusiveFile(name string, access uint32) (*os.File, error) {
	if err := d.ensureStable(); err != nil {
		return nil, err
	}
	file, err := openWindowsRelative(d.file, name, access, windows.FILE_CREATE, false)
	if err != nil {
		return nil, err
	}
	if err = verifyWindowsHandle(file, filepath.Join(d.path, name)); err == nil {
		err = d.ensureStable()
	}
	if err != nil {
		file.Close()
		return nil, err
	}
	return file, nil
}

func (d *saveDirectory) remove(name string) error {
	file, err := openWindowsRelative(d.file, name, windows.DELETE|windows.SYNCHRONIZE,
		windows.FILE_OPEN, false)
	if err != nil {
		return err
	}
	defer file.Close()
	deleteFile := byte(1)
	var status windows.IO_STATUS_BLOCK
	err = windows.NtSetInformationFile(windows.Handle(file.Fd()), &status, &deleteFile, 1,
		windows.FileDispositionInformation)
	return windowsNTError(err)
}

func (d *saveDirectory) sync() error { return nil }

func (d *saveDirectory) ensureStable() error {
	if err := verifyWindowsHandle(d.file, d.path); err != nil {
		return err
	}
	current, err := openWindowsAbsolute(d.path, true)
	if err != nil {
		return err
	}
	defer current.Close()
	openedInfo, err := d.file.Stat()
	if err != nil {
		return err
	}
	currentInfo, err := current.Stat()
	if err != nil {
		return err
	}
	if !os.SameFile(openedInfo, currentInfo) {
		return errors.New("workspace directory changed")
	}
	return nil
}

func openWindowsAbsolute(path string, directory bool) (*os.File, error) {
	name, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return nil, err
	}
	flags := uint32(windows.FILE_FLAG_OPEN_REPARSE_POINT)
	if directory {
		flags |= windows.FILE_FLAG_BACKUP_SEMANTICS
	}
	share := uint32(windowsShareAll)
	if directory {
		share = windowsShareStableDirectory
	}
	handle, err := windows.CreateFile(name, windows.FILE_GENERIC_READ, share, nil,
		windows.OPEN_EXISTING, flags, 0)
	if err != nil {
		return nil, err
	}
	file := os.NewFile(uintptr(handle), path)
	if err = verifyWindowsHandle(file, path); err != nil {
		file.Close()
		return nil, err
	}
	return file, nil
}

func openWindowsRelative(parent *os.File, name string, access, disposition uint32, directory bool) (*os.File, error) {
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
	share := uint32(windowsShareAll)
	if directory {
		share = windowsShareStableDirectory
	}
	err = windows.NtCreateFile(&handle, access, attributes, &status, nil, windows.FILE_ATTRIBUTE_NORMAL,
		share, disposition, options, 0, 0)
	if err != nil {
		return nil, windowsNTError(err)
	}
	return os.NewFile(uintptr(handle), name), nil
}

func verifyWindowsHandle(file *os.File, expected string) error {
	var info windows.ByHandleFileInformation
	if err := windows.GetFileInformationByHandle(windows.Handle(file.Fd()), &info); err != nil {
		return err
	}
	if info.FileAttributes&windows.FILE_ATTRIBUTE_REPARSE_POINT != 0 {
		return errors.New("symbolic links and reparse points are not supported")
	}
	actual, err := finalWindowsPath(windows.Handle(file.Fd()))
	if err != nil {
		return err
	}
	if !samePath(actual, expected) {
		return errors.New("opened item is outside the workspace")
	}
	return nil
}

func finalWindowsPath(handle windows.Handle) (string, error) {
	buffer := make([]uint16, windows.MAX_LONG_PATH)
	length, err := windows.GetFinalPathNameByHandle(handle, &buffer[0], uint32(len(buffer)), 0)
	if err != nil {
		return "", err
	}
	if length >= uint32(len(buffer)) {
		buffer = make([]uint16, length+1)
		length, err = windows.GetFinalPathNameByHandle(handle, &buffer[0], uint32(len(buffer)), 0)
		if err != nil {
			return "", err
		}
	}
	path := windows.UTF16ToString(buffer[:length])
	if strings.HasPrefix(path, `\\?\UNC\`) {
		return `\\` + strings.TrimPrefix(path, `\\?\UNC\`), nil
	}
	return strings.TrimPrefix(path, `\\?\`), nil
}

func windowsNTError(err error) error {
	if status, ok := err.(windows.NTStatus); ok {
		return status.Errno()
	}
	return err
}

func samePath(left, right string) bool {
	left, _ = filepath.Abs(left)
	right, _ = filepath.Abs(right)
	return strings.EqualFold(filepath.Clean(left), filepath.Clean(right))
}
