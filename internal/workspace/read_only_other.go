//go:build !windows

package workspace

import "os"

func platformReadOnly(*os.File) bool { return false }

func openDocumentForSave(directory *saveDirectory, name string) (*os.File, error) {
	return directory.openFile(name, true)
}
