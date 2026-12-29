//go:build darwin && cgo

package workspace

/*
#include <sys/attr.h>
#include <sys/vnode.h>
#include <unistd.h>

static int mdwn_folder_attributes(int fd, void *buffer, size_t size) {
	struct attrlist list = {0};
	list.bitmapcount = ATTR_BIT_MAP_COUNT;
	list.commonattr = ATTR_CMN_RETURNED_ATTRS | ATTR_CMN_NAME | ATTR_CMN_DEVID |
		ATTR_CMN_OBJTYPE | ATTR_CMN_FNDRINFO | ATTR_CMN_FILEID | ATTR_CMN_CRTIME |
		ATTR_CMN_MODTIME;
	list.fileattr = ATTR_FILE_DATALENGTH; // not returned for a folder
	return getattrlistbulk(fd, &list, buffer, size, 0);
}
*/
import "C"

import (
	"encoding/binary"
	"errors"
	"unsafe"

	"golang.org/x/sys/unix"
)

// readFolderAttributes asks the folder once for what the scan would otherwise
// ask each entry for in turn - its identity, its kind, and its Finder label -
// through getattrlistbulk on the folder handle already opened. The label used
// to cost opening every document, checking the handle was still the entry
// listed, reading the label from it and checking again: six calls a document,
// most of the time a rescan took. A record carries all three from one look at
// the entry, so they cannot belong to different files, and nothing is opened.
//
// Only plain files and folders are given. Anything else - a link above all -
// is left for the scan to inspect itself, which is how it refuses them.
func readFolderAttributes(directory *saveDirectory) (map[string]folderEntryAttributes, error) {
	// A handle of its own: the bulk read moves the handle's place in the folder,
	// which the listing of this same folder also reads by.
	fd, err := unix.Openat(int(directory.file.Fd()), ".", unix.O_RDONLY|unix.O_DIRECTORY|unix.O_CLOEXEC, 0)
	if err != nil {
		return nil, err
	}
	defer unix.Close(fd)
	found := map[string]folderEntryAttributes{}
	buffer := make([]byte, 16*1024) // about 150 entries a call
	for {
		count, err := C.mdwn_folder_attributes(C.int(fd), unsafe.Pointer(&buffer[0]), C.size_t(len(buffer)))
		if count < 0 {
			if errors.Is(err, unix.EINTR) {
				continue
			}
			return nil, err
		}
		if count == 0 {
			return found, nil
		}
		records := buffer
		for range int(count) {
			if len(records) < 4 {
				return nil, errors.New("folder attributes ended early")
			}
			length := int(binary.LittleEndian.Uint32(records))
			if length < 4 || length > len(records) {
				return nil, errors.New("folder attributes ended early")
			}
			if name, entry, ok := parseFolderAttributes(records[:length]); ok {
				found[name] = entry
			}
			records = records[length:]
		}
	}
}

// parseFolderAttributes reads one record: its length, the set of attributes it
// holds, then those attributes in the order of their bits.
func parseFolderAttributes(record []byte) (string, folderEntryAttributes, bool) {
	const header = 4 + 5*4 // length, then attribute_set_t
	const body = 8 + 4 + 4 + 16 + 32 + 8
	if len(record) < header+body {
		return "", folderEntryAttributes{}, false
	}
	returned := binary.LittleEndian.Uint32(record[4:])
	wanted := uint32(C.ATTR_CMN_NAME | C.ATTR_CMN_DEVID | C.ATTR_CMN_OBJTYPE | C.ATTR_CMN_FNDRINFO | C.ATTR_CMN_FILEID |
		C.ATTR_CMN_MODTIME)
	if returned&wanted != wanted {
		return "", folderEntryAttributes{}, false
	}
	at := header
	nameOffset := int(int32(binary.LittleEndian.Uint32(record[at:])))
	nameLength := int(binary.LittleEndian.Uint32(record[at+4:]))
	start := at + nameOffset
	if nameLength < 1 || start < at || start+nameLength > len(record) {
		return "", folderEntryAttributes{}, false
	}
	name := string(record[start : start+nameLength-1]) // without its NUL
	at += 8
	device := int32(binary.LittleEndian.Uint32(record[at:]))
	at += 4
	kind := binary.LittleEndian.Uint32(record[at:])
	at += 4
	created := ""
	if returned&C.ATTR_CMN_CRTIME != 0 { // not every volume keeps it
		if len(record) < header+body+16 {
			return "", folderEntryAttributes{}, false
		}
		seconds := int64(binary.LittleEndian.Uint64(record[at:]))
		nanoseconds := int64(binary.LittleEndian.Uint64(record[at+8:]))
		created = createdAt(seconds*1e9 + nanoseconds)
		at += 16
	}
	seconds := int64(binary.LittleEndian.Uint64(record[at:]))
	nanoseconds := int64(binary.LittleEndian.Uint64(record[at+8:]))
	stamp := documentStamp{modified: seconds*1e9 + nanoseconds}
	at += 16
	finderInfo := record[at : at+32]
	at += 32
	inode := binary.LittleEndian.Uint64(record[at:])
	at += 8

	var mode uint64
	switch kind {
	case C.VREG:
		// Without its size, a save of MDWN's own would look like another program's.
		if binary.LittleEndian.Uint32(record[4+3*4:])&C.ATTR_FILE_DATALENGTH == 0 || len(record) < at+8 {
			return "", folderEntryAttributes{}, false
		}
		stamp.size = int64(binary.LittleEndian.Uint64(record[at:]))
		mode = unix.S_IFREG
	case C.VDIR:
		mode = unix.S_IFDIR
		stamp = documentStamp{}
	default:
		return "", folderEntryAttributes{}, false
	}
	flags := binary.BigEndian.Uint16(finderInfo[8:10])
	return name, folderEntryAttributes{
		inspected: inspectedEntry{
			// The same identity inspectEntryIdentity makes from a stat.
			identity: opaqueEntryIdentity("unix", uint64(device), inode, mode),
			isDir:    mode == unix.S_IFDIR,
			created:  created,
			stamp:    stamp,
		},
		label: int((flags & 0x000e) >> 1),
	}, true
}
