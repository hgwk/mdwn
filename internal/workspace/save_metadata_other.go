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

func saveMetadataFingerprint(*os.File) (string, error) {
	return fmt.Sprintf("%x", sha256.Sum256(nil)), nil
}
