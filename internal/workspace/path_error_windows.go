//go:build windows

package workspace

import (
	"errors"

	"golang.org/x/sys/windows"
)

func isNotDirectoryError(err error) bool     { return errors.Is(err, windows.ERROR_DIRECTORY) }
func isSymlinkTraversalError(err error) bool { return errors.Is(err, errSymbolicLinksUnsupported) }
func isTransientIdentityError(err error) bool {
	return errors.Is(err, windows.ERROR_SHARING_VIOLATION) || errors.Is(err, windows.ERROR_LOCK_VIOLATION)
}
