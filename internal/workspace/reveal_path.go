package workspace

import (
	"errors"
	"os"
)

// RevealablePath returns an entry's path for showing it in the system's file
// manager, once it is known to be inside the workspace, reached through no
// symbolic link, and present. Nothing is changed; this only answers where.
func (s *Service) RevealablePath(path string) (string, error) {
	resolved, err := s.resolveWithinRoot(path)
	if err != nil {
		return "", err
	}
	if _, err := os.Lstat(resolved); err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return "", errors.New("the item is no longer there")
		}
		return "", err
	}
	return resolved, nil
}
