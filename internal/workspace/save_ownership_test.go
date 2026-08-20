//go:build !windows

package workspace

import (
	"errors"
	"os"
	"path/filepath"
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

func TestCommitValidationDetectsOwnershipChanges(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("before"), 0o644); err != nil {
		t.Fatal(err)
	}
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	defer directory.Close()
	source, err := openSaveSource(directory, "note.md")
	if err != nil {
		t.Fatal(err)
	}
	defer source.file.Close()
	stat := source.info.Sys().(*syscall.Stat_t)
	newGroup := alternateTestGroup(t, int(stat.Gid))
	if err = os.Chown(path, -1, newGroup); err != nil {
		t.Skipf("cannot change the test file group: %v", err)
	}
	if err = validateDisplacedSource(directory, "note.md", source); !errors.Is(err, ErrConflict) {
		t.Fatalf("ownership change was not rejected: %v", err)
	}
}

func alternateTestGroup(t *testing.T, current int) int {
	t.Helper()
	groups, err := os.Getgroups()
	if err != nil {
		t.Skipf("cannot list groups: %v", err)
	}
	for _, group := range groups {
		if group != current {
			return group
		}
	}
	if os.Geteuid() == 0 {
		return current + 1
	}
	t.Skip("the current account has no alternate group for an ownership race")
	return current
}
