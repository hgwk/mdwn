//go:build darwin

package workspace

/*
#include <copyfile.h>
#include <stdlib.h>

int mdwnCopyACL(const char *source, const char *destination) {
    return copyfile(source, destination, NULL, COPYFILE_ACL);
}
*/
import "C"

import (
	"bytes"
	"errors"
	"fmt"
	"unsafe"

	"golang.org/x/sys/unix"
)

func copySaveMetadata(source, destination string) error {
	cSource := C.CString(source)
	cDestination := C.CString(destination)
	defer C.free(unsafe.Pointer(cSource))
	defer C.free(unsafe.Pointer(cDestination))
	if result := C.mdwnCopyACL(cSource, cDestination); result != 0 {
		return fmt.Errorf("copy file ACL: status %d", int(result))
	}
	names, err := extendedAttributeNames(source)
	if err != nil {
		return err
	}
	for _, name := range names {
		value, valueErr := extendedAttribute(source, name)
		if valueErr != nil {
			return valueErr
		}
		if valueErr = unix.Setxattr(destination, name, value, 0); valueErr != nil {
			return valueErr
		}
	}
	return nil
}

func extendedAttributeNames(path string) ([]string, error) {
	size, err := unix.Listxattr(path, nil)
	if err != nil || size == 0 {
		return nil, err
	}
	buffer := make([]byte, size)
	size, err = unix.Listxattr(path, buffer)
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

func extendedAttribute(path, name string) ([]byte, error) {
	size, err := unix.Getxattr(path, name, nil)
	if err != nil {
		return nil, err
	}
	if size == 0 {
		return nil, nil
	}
	buffer := make([]byte, size)
	size, err = unix.Getxattr(path, name, buffer)
	if errors.Is(err, unix.ERANGE) {
		return extendedAttribute(path, name)
	}
	return buffer[:size], err
}
