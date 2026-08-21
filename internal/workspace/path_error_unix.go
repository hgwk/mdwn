//go:build !windows

package workspace

import (
	"errors"

	"golang.org/x/sys/unix"
)

func isNotDirectoryError(err error) bool     { return errors.Is(err, unix.ENOTDIR) }
func isSymlinkTraversalError(err error) bool { return errors.Is(err, unix.ELOOP) }
func isTransientIdentityError(error) bool    { return false }
