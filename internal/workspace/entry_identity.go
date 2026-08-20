package workspace

import (
	"crypto/sha256"
	"encoding/binary"
	"fmt"
)

type inspectedEntry struct {
	identity string
	isDir    bool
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
