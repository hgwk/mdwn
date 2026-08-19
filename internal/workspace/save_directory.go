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
	file *os.File
	path string
}

func (d *saveDirectory) Close() error { return d.file.Close() }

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
	return opened, filepath.Base(relative), err
}

func temporarySaveName() (string, error) {
	var random [12]byte
	if _, err := rand.Read(random[:]); err != nil {
		return "", err
	}
	return ".mdwn-save-" + hex.EncodeToString(random[:]), nil
}
