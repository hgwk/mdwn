//go:build windows

package workspace

import "os"

func directoryContainsExactName(directory *saveDirectory, name string) (bool, error) {
	duplicate, err := openWindowsAbsolute(directory.path, true)
	if err != nil {
		return false, err
	}
	defer duplicate.Close()
	opened, err := directory.file.Stat()
	if err != nil {
		return false, err
	}
	current, err := duplicate.Stat()
	if err != nil || !os.SameFile(opened, current) {
		return false, errWorkspaceRootChanged
	}
	entries, err := duplicate.ReadDir(-1)
	if err != nil {
		return false, err
	}
	for _, entry := range entries {
		if entry.Name() == name {
			return true, nil
		}
	}
	return false, nil
}
