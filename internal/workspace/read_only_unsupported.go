//go:build !darwin && !linux && !windows

package workspace

func platformDirectorySaveCapability(*saveDirectory) saveCapability {
	// These targets deliberately refuse atomic commit; presenting their
	// documents as writable would promise a save implementation they do not have.
	return saveCapabilityDenied
}
