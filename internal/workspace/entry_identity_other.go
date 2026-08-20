//go:build !darwin && !linux && !windows

package workspace

import "errors"

func inspectEntryIdentity(*saveDirectory, string) (inspectedEntry, error) {
	return inspectedEntry{}, errors.New("stable entry verification is unavailable on this platform")
}
