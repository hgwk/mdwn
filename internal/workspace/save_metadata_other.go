//go:build !darwin && !linux && !windows

package workspace

import (
	"crypto/sha256"
	"fmt"
	"os"
)

func copySaveMetadata(source, destination *os.File) error {
	return copySaveOwnership(source, destination)
}

func saveMetadataFingerprint(file *os.File) (string, error) {
	ownership, err := saveOwnershipFingerprint(file)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%x", sha256.Sum256([]byte(ownership))), nil
}
