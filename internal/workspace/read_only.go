package workspace

import (
	"errors"
	"os"
)

type saveCapability uint8

const (
	saveCapabilityUnknown saveCapability = iota
	saveCapabilityAllowed
	saveCapabilityDenied
)

// documentIsReadOnly combines the portable mode marker with the platform's
// native read-only attribute and an actual write-open. The last check is what
// honours ACLs for the current process; mode bits alone cannot answer that.
func documentIsReadOnly(directory *saveDirectory, name string, file *os.File, info os.FileInfo) bool {
	if info.Mode().Perm()&0o222 == 0 || platformReadOnly(file) {
		return true
	}
	writable, err := openDocumentForSave(directory, name)
	if err != nil {
		return errors.Is(err, os.ErrPermission)
	}
	_ = writable.Close()
	return replacingIsForbidden(directory, name)
}

// A save creates a candidate beside the document. This check must therefore ask
// about the directory, but Read itself must remain read-only: probing by actually
// creating and deleting a file changes directory metadata and introduces an
// unlink race. Platform checks return unknown for transient failures so a full
// disk, stale share or exhausted descriptor table is not mislabeled read-only.
func directoryIsReadOnly(directory *saveDirectory) bool {
	return platformDirectorySaveCapability(directory) == saveCapabilityDenied
}
