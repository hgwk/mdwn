//go:build !darwin && !linux && !windows

package workspace

import (
	"errors"
	"runtime"
)

func renameNoReplace(string, string) error {
	return errors.New("atomic move without overwriting is unavailable on " + runtime.GOOS)
}
