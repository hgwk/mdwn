//go:build !windows

package workspace

import (
	"errors"
	"os"
	"syscall"
	"testing"
)

// Preserving the owner is best effort. A document the reader can write but does
// not own cannot be chowned back without privileges, and refusing the whole
// save over that would put a field Unix rewrites on any rename-based save ahead
// of the content itself.
func TestOwnershipFailuresThatMustNotStopASave(t *testing.T) {
	tolerable := map[string]error{
		"not permitted":  syscall.EPERM,
		"not supported":  syscall.ENOTSUP,
		"not applicable": syscall.EINVAL,
		"wrapped":        os.ErrPermission,
	}
	for name, err := range tolerable {
		if !tolerableOwnershipError(err) {
			t.Errorf("%s: should not stop the save: %v", name, err)
		}
	}

	fatal := map[string]error{
		"out of space": syscall.ENOSPC,
		"read only fs": syscall.EROFS,
		"unknown":      errors.New("something else"),
	}
	for name, err := range fatal {
		if tolerableOwnershipError(err) {
			t.Errorf("%s: should still stop the save: %v", name, err)
		}
	}
}
