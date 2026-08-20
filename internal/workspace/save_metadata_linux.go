//go:build linux

package workspace

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"fmt"
	"os"
	"sort"

	"golang.org/x/sys/unix"
)

func copySaveMetadata(source, destination *os.File) error {
	names, err := linuxXattrNames(source)
	if err != nil {
		return err
	}
	for _, name := range names {
		value, valueErr := linuxXattr(source, name)
		if valueErr != nil {
			return valueErr
		}
		if valueErr = unix.Fsetxattr(int(destination.Fd()), name, value, 0); valueErr != nil {
			return valueErr
		}
	}
	return copySaveOwnership(source, destination)
}

func saveMetadataFingerprint(file *os.File) (string, error) {
	ownership, err := saveOwnershipFingerprint(file)
	if err != nil {
		return "", err
	}
	names, err := linuxXattrNames(file)
	if err != nil {
		return "", err
	}
	sort.Strings(names)
	hash := sha256.New()
	hash.Write([]byte("ownership\x00"))
	hash.Write([]byte(ownership))
	hash.Write([]byte{0})
	for _, name := range names {
		value, valueErr := linuxXattr(file, name)
		if valueErr != nil {
			return "", valueErr
		}
		hash.Write([]byte(name))
		hash.Write([]byte{0})
		hash.Write(value)
		hash.Write([]byte{0})
	}
	return fmt.Sprintf("%x", hash.Sum(nil)), nil
}

func linuxXattrNames(file *os.File) ([]string, error) {
	size, err := unix.Flistxattr(int(file.Fd()), nil)
	if err != nil || size == 0 {
		return nil, err
	}
	buffer := make([]byte, size)
	size, err = unix.Flistxattr(int(file.Fd()), buffer)
	if err != nil {
		return nil, err
	}
	parts := bytes.Split(buffer[:size], []byte{0})
	names := make([]string, 0, len(parts))
	for _, part := range parts {
		if len(part) > 0 {
			names = append(names, string(part))
		}
	}
	return names, nil
}

func linuxXattr(file *os.File, name string) ([]byte, error) {
	size, err := unix.Fgetxattr(int(file.Fd()), name, nil)
	if err != nil {
		return nil, err
	}
	buffer := make([]byte, size)
	size, err = unix.Fgetxattr(int(file.Fd()), name, buffer)
	if errors.Is(err, unix.ERANGE) {
		return linuxXattr(file, name)
	}
	return buffer[:size], err
}
