//go:build !darwin && !freebsd && !linux && !windows

package workspace

import "os"

func openFileIdentity(*os.File) (string, bool, error) {
	return "", false, errStableEntryIdentityUnavailable
}
