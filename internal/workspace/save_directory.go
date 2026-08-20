package workspace

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"strings"
)

type saveDirectory struct {
	file   *os.File
	path   string
	guards []*os.File
}

func (d *saveDirectory) Close() error {
	failures := []error{d.file.Close()}
	for index := len(d.guards) - 1; index >= 0; index-- {
		failures = append(failures, d.guards[index].Close())
	}
	return errors.Join(failures...)
}

func (s *Service) openPathDirectory(path string) (*saveDirectory, string, error) {
	relative, err := filepath.Rel(s.root, path)
	// ".." alone is not the only way out: "../elsewhere/note.md" also escapes,
	// and openStableDirectory would happily walk that ".." with openat. This
	// mirrors resolveWithinRoot so the second layer refuses what the first does.
	if err != nil || relative == ".." || strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
		return nil, "", errors.New("path is outside the workspace")
	}
	directory := filepath.Dir(relative)
	opened, err := openStableDirectory(s.rootReal, directory)
	if err != nil {
		// A workspace on a removable drive, or renamed in Finder while MDWN is
		// open, lands here. openStableDirectory returns the bare errno from
		// opening the root, which named nothing at all when reading and read as a
		// permission problem when saving - at a location that no longer exists.
		// The workspace going away is also not the same as a folder inside it
		// going away: nothing can be recreated in a workspace that is gone.
		if _, statErr := os.Stat(s.rootReal); statErr != nil {
			return nil, "", workspaceRefusal(statErr, s.root)
		}
		return nil, "", entryRefusal(err, filepath.Base(directory))
	}
	return opened, filepath.Base(relative), nil
}

func temporarySaveName() (string, error) {
	var random [12]byte
	if _, err := rand.Read(random[:]); err != nil {
		return "", err
	}
	return ".mdwn-save-" + hex.EncodeToString(random[:]), nil
}
