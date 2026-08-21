//go:build !darwin && !freebsd && !linux && !windows

package workspace

func inspectEntryIdentity(*saveDirectory, string) (inspectedEntry, error) {
	return inspectedEntry{}, errStableEntryIdentityUnavailable
}
