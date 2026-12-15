//go:build !darwin || !cgo

package workspace

// readFolderAttributes has no one-call form here, so every entry is inspected
// by itself as the scan always did.
func readFolderAttributes(*saveDirectory) (map[string]folderEntryAttributes, error) {
	return nil, nil
}
