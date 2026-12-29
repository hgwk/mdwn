package workspace

import (
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"os"
	"strconv"
)

type inspectedEntry struct {
	identity string
	isDir    bool
	created  string // see Entry.Created
	stamp    documentStamp
}

// createdAt is a time as Entry.Created has it: empty for none, and text because
// nanoseconds do not fit the numbers of the interface.
func createdAt(nanoseconds int64) string {
	if nanoseconds <= 0 {
		return ""
	}
	return strconv.FormatInt(nanoseconds, 10)
}

var errStableEntryIdentityUnavailable = errors.New("stable entry identity is unavailable")
var errSymbolicLinksUnsupported = errors.New("symbolic links and reparse points are not supported")

func sameInspectedEntry(left, right inspectedEntry) bool {
	return left.identity != "" && left.identity == right.identity && left.isDir == right.isDir
}

func inspectOpenFile(file *os.File, isDir bool) (inspectedEntry, error) {
	identity, actualDirectory, err := openFileIdentity(file)
	if err != nil {
		return inspectedEntry{}, err
	}
	if actualDirectory != isDir {
		return inspectedEntry{}, errors.New("entry type changed")
	}
	return inspectedEntry{identity: identity, isDir: isDir}, nil
}

func optionalIdentity(inspected inspectedEntry, err error) (inspectedEntry, error) {
	if errors.Is(err, errStableEntryIdentityUnavailable) {
		return inspectedEntry{}, nil
	}
	return inspected, err
}

func opaqueEntryIdentity(platform string, values ...uint64) string {
	hash := sha256.New()
	hash.Write([]byte(platform))
	hash.Write([]byte{0})
	var encoded [8]byte
	for _, value := range values {
		binary.BigEndian.PutUint64(encoded[:], value)
		hash.Write(encoded[:])
	}
	return fmt.Sprintf("%x", hash.Sum(nil))
}
