package workspace

import (
	"errors"
	"os"
)

// documentIsReadOnly combines the portable mode marker with the platform's
// native read-only attribute and an actual write-open. The last check is what
// honours ACLs for the current process; mode bits alone cannot answer that.
func documentIsReadOnly(directory *saveDirectory, name string, file *os.File, info os.FileInfo) bool {
	if info.Mode().Perm()&0o222 == 0 || platformReadOnly(file) {
		return true
	}
	writable, err := directory.openFile(name, true)
	if err != nil {
		return errors.Is(err, os.ErrPermission)
	}
	_ = writable.Close()
	return false
}

// A save does not write through the document: it writes a temporary file beside
// it and renames that over the top. So a perfectly writable document in a folder
// that accepts no new entries cannot be saved either, and asking only about the
// file opened it with no note at all until one keystroke later reported that it
// could not be written. This asks the question the save will ask, with the call
// the save itself uses, and puts the directory back exactly as it was.
//
// Only the note shown when a document is opened consults this. A save that has
// already failed knows exactly why, and says "cannot be written here" rather
// than calling a writable document read-only.
func directoryAcceptsAnEntry(directory *saveDirectory) bool {
	candidate, name, err := directory.createCandidate(false)
	if err != nil {
		return false
	}
	_ = candidate.Close()
	_ = directory.remove(name)
	return true
}
