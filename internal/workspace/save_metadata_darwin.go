//go:build darwin

package workspace

/*
#include <copyfile.h>
#include <sys/acl.h>
#include <stdlib.h>
#include <string.h>
#include <sys/attr.h>
#include <sys/stat.h>
#include <unistd.h>

int mdwnCopyACLFD(int source, int destination) {
    return fcopyfile(source, destination, NULL, COPYFILE_ACL);
}

void mdwnCopyCreatedAndHiddenFD(int source, int destination) {
    struct stat found;
    if (fstat(source, &found) != 0) return;
    struct attrlist wanted;
    memset(&wanted, 0, sizeof wanted);
    wanted.bitmapcount = ATTR_BIT_MAP_COUNT;
    wanted.commonattr = ATTR_CMN_CRTIME;
    fsetattrlist(destination, &wanted, &found.st_birthtimespec, sizeof found.st_birthtimespec, 0);
    if (found.st_flags & UF_HIDDEN) fchflags(destination, UF_HIDDEN);
}

char *mdwnACLText(int fd) {
    acl_t acl = acl_get_fd_np(fd, ACL_TYPE_EXTENDED);
    if (acl == NULL) return NULL;
    char *text = acl_to_text(acl, NULL);
    acl_free(acl);
    return text;
}

void mdwnACLFree(char *text) { if (text != NULL) acl_free(text); }
*/
import "C"

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"fmt"
	"os"
	"slices"

	"golang.org/x/sys/unix"
)

func copySaveMetadata(source, destination *os.File) error {
	if result := C.mdwnCopyACLFD(C.int(source.Fd()), C.int(destination.Fd())); result != 0 {
		return fmt.Errorf("copy file ACL: status %d", int(result))
	}
	// The day the document was made, where the volume keeps one, and whether Finder
	// shows it. Neither is worth failing a save.
	C.mdwnCopyCreatedAndHiddenFD(C.int(source.Fd()), C.int(destination.Fd()))
	names, err := extendedAttributeNames(source)
	if err != nil {
		return err
	}
	for _, name := range names {
		value, valueErr := extendedAttribute(source, name)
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
	names, err := extendedAttributeNames(file)
	if err != nil {
		return "", err
	}
	names = comparedAttributeNames(names)
	hash := sha256.New()
	hash.Write([]byte("ownership\x00"))
	hash.Write([]byte(ownership))
	hash.Write([]byte{0})
	for _, name := range names {
		value, valueErr := extendedAttribute(file, name)
		if valueErr != nil {
			return "", valueErr
		}
		hash.Write([]byte(name))
		hash.Write([]byte{0})
		hash.Write(value)
		hash.Write([]byte{0})
	}
	acl := C.mdwnACLText(C.int(file.Fd()))
	if acl != nil {
		hash.Write([]byte(C.GoString(acl)))
		C.mdwnACLFree(acl)
	}
	return fmt.Sprintf("%x", hash.Sum(nil)), nil
}

// comparedAttributeNames leaves out the note macOS keeps of which app last
// touched a file. The system rewrites it during the swap of a save when that was
// another app, so comparing it reported a conflict nobody had made on the first
// save after any other program wrote the document.
func comparedAttributeNames(names []string) []string {
	compared := slices.DeleteFunc(slices.Clone(names), func(name string) bool {
		return name == "com.apple.provenance"
	})
	slices.Sort(compared)
	return compared
}

func extendedAttributeNames(file *os.File) ([]string, error) {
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

func extendedAttribute(file *os.File, name string) ([]byte, error) {
	size, err := unix.Fgetxattr(int(file.Fd()), name, nil)
	if err != nil {
		return nil, err
	}
	if size == 0 {
		return nil, nil
	}
	buffer := make([]byte, size)
	size, err = unix.Fgetxattr(int(file.Fd()), name, buffer)
	if errors.Is(err, unix.ERANGE) {
		return extendedAttribute(file, name)
	}
	return buffer[:size], err
}
