//go:build !darwin && !linux && !windows

package workspace

import (
	"errors"
	"os"
	"runtime"
)

func createDirectoryAt(*saveDirectory, string, os.FileMode) (inspectedEntry, error) {
	return inspectedEntry{}, errors.New("stable folder creation is unavailable on " + runtime.GOOS)
}

func renameEntryAt(*saveDirectory, string, *saveDirectory, string, inspectedEntry, bool) error {
	return errors.New("stable move is unavailable on " + runtime.GOOS)
}
