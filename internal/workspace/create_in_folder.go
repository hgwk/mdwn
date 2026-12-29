package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
)

// folderNamedIn takes a new document's name as typed - "notes/today" - and
// returns the folder it goes in and the name it has there. Every part is
// checked before any folder is made.
func (s *Service) folderNamedIn(parent, typed string) (string, string, error) {
	parts := strings.Split(filepath.ToSlash(typed), "/")
	for index, part := range parts {
		valid, err := validName(part)
		if err != nil {
			return "", "", err
		}
		parts[index] = valid
	}
	folders, name := parts[:len(parts)-1], parts[len(parts)-1]
	for _, folder := range folders {
		within, err := s.resolveWithinRoot(parent)
		if err != nil {
			return "", "", err
		}
		listed, err := folderAsListed(within, folder)
		if err != nil {
			return "", "", entryRefusal(err, folder)
		}
		if listed == "" {
			made, err := s.CreateFolder(within, folder)
			if err != nil {
				return "", "", err
			}
			parent = made.Path
			continue
		}
		parent = filepath.Join(within, listed)
	}
	return parent, name, nil
}

// folderAsListed finds what is at a name, spelled the way the folder lists it,
// or gives an empty name for nothing. A volume can find an entry whatever its
// case and however its Hangul is composed, and the window knows documents by
// the listed spelling.
func folderAsListed(parent, name string) (string, error) {
	wanted, err := os.Lstat(filepath.Join(parent, name))
	if errors.Is(err, os.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	items, err := os.ReadDir(parent)
	if err != nil {
		return "", err
	}
	listed := name
	for _, item := range items {
		if item.Name() == name {
			return name, nil
		}
		if !strings.EqualFold(composed(item.Name()), composed(name)) {
			continue
		}
		if info, err := item.Info(); err == nil && os.SameFile(info, wanted) {
			listed = item.Name()
		}
	}
	return listed, nil
}
