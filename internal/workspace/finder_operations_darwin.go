//go:build darwin

package workspace

import (
	"bytes"
	"encoding/binary"
	"errors"
	"os"
	"unsafe"

	"golang.org/x/sys/unix"
)

func setFinderLabelStable(s *Service, resolved string, expected inspectedEntry, label int) error {
	file, closeEntry, err := openStableFinderEntry(s, resolved, expected)
	if err != nil {
		return err
	}
	defer closeEntry()
	return writeFinderLabelHandle(file, label)
}

func writeFinderLabelHandle(file *os.File, label int) error {
	var finderInfo [32]byte
	size, readErr := unix.Fgetxattr(int(file.Fd()), "com.apple.FinderInfo", finderInfo[:])
	if readErr != nil && !errors.Is(readErr, unix.ENOATTR) {
		return readErr
	}
	if errors.Is(readErr, unix.ENOATTR) {
		size = 0
	}
	if size < len(finderInfo) {
		clear(finderInfo[size:])
	}
	flags := binary.BigEndian.Uint16(finderInfo[8:10])
	flags = (flags &^ 0x000e) | uint16(label<<1)
	binary.BigEndian.PutUint16(finderInfo[8:10], flags)
	return unix.Fsetxattr(int(file.Fd()), "com.apple.FinderInfo", finderInfo[:], 0)
}

func setFinderIconStable(s *Service, resolved string, expected inspectedEntry, imagePath string) error {
	return mutateFinderPath(s, resolved, expected, func(path string) error {
		return writeFinderIcon(path, imagePath)
	})
}

func setFolderEmojiIconStable(s *Service, resolved string, expected inspectedEntry, emoji string) error {
	return mutateFinderPath(s, resolved, expected, func(path string) error {
		return writeFolderEmojiIcon(path, emoji)
	})
}

func resetFinderIconStable(s *Service, resolved string, expected inspectedEntry) error {
	return mutateFinderPath(s, resolved, expected, resetFinderIcon)
}

func mutateFinderPath(
	s *Service, resolved string, expected inspectedEntry, action func(string) error,
) error {
	file, closeEntry, err := openStableFinderEntry(s, resolved, expected)
	if err != nil {
		return err
	}
	defer closeEntry()
	actualPath, err := darwinPathFromFile(file)
	if err != nil {
		return err
	}
	handleInfo, err := file.Stat()
	if err != nil {
		return err
	}
	current, err := os.Stat(actualPath)
	if err != nil || !os.SameFile(handleInfo, current) {
		return errEntryChangedDuringMutation
	}
	// NSWorkspace has no handle-relative icon API. The file-reference path is
	// derived from the verified handle and checked again afterward; another
	// same-authority process can still replace this final name during the call.
	if err = action(actualPath); err != nil {
		return err
	}
	current, err = os.Stat(actualPath)
	if err != nil || !os.SameFile(handleInfo, current) {
		return errors.Join(errEntryChangedDuringMutation, errMutationApplied)
	}
	return nil
}

func openStableFinderEntry(
	s *Service, resolved string, expected inspectedEntry,
) (*os.File, func(), error) {
	directory, name, err := s.openPathDirectory(resolved)
	if err != nil {
		return nil, nil, err
	}
	closeEntry := func() { _ = directory.Close() }
	var file *os.File
	if expected.isDir {
		child, openErr := directory.openChildDirectory(name)
		if openErr != nil {
			closeEntry()
			return nil, nil, openErr
		}
		file = child.file
		closeEntry = func() { _ = child.Close(); _ = directory.Close() }
	} else {
		file, err = directory.openFile(name, false)
		if err != nil {
			closeEntry()
			return nil, nil, err
		}
		closeEntry = func() { _ = file.Close(); _ = directory.Close() }
	}
	opened, err := inspectOpenFile(file, expected.isDir)
	if err != nil || !sameInspectedEntry(expected, opened) {
		closeEntry()
		return nil, nil, errEntryChangedDuringMutation
	}
	return file, closeEntry, nil
}

func darwinPathFromFile(file *os.File) (string, error) {
	var buffer [4096]byte
	_, _, errno := unix.Syscall(unix.SYS_FCNTL, file.Fd(), unix.F_GETPATH,
		uintptr(unsafe.Pointer(&buffer[0])))
	if errno != 0 {
		return "", errno
	}
	if index := bytes.IndexByte(buffer[:], 0); index >= 0 {
		return string(buffer[:index]), nil
	}
	return "", errors.New("Finder path is too long")
}
