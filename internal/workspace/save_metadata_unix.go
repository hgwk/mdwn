//go:build !windows

package workspace

import (
	"errors"
	"fmt"
	"os"
	"syscall"
)

// tolerableOwnershipError reports a chown failure that must not stop a save.
// Preserving the owner is best effort: a document the reader can write but does
// not own - one in a shared folder, or from another account - cannot be chowned
// back without privileges, and refusing the whole save over that would put a
// field Unix rewrites on any rename-based save ahead of the content itself.
func tolerableOwnershipError(err error) bool {
	return errors.Is(err, os.ErrPermission) ||
		errors.Is(err, syscall.ENOTSUP) ||
		errors.Is(err, syscall.EINVAL)
}

func copySaveOwnership(source, destination *os.File) error {
	info, err := source.Stat()
	if err != nil {
		return err
	}
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok {
		return nil
	}
	if err := destination.Chown(int(stat.Uid), int(stat.Gid)); err != nil && !tolerableOwnershipError(err) {
		return err
	}
	return nil
}

func saveOwnershipFingerprint(file *os.File) (string, error) {
	info, err := file.Stat()
	if err != nil {
		return "", err
	}
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok {
		return "", nil
	}
	return fmt.Sprintf("%d:%d", stat.Uid, stat.Gid), nil
}
