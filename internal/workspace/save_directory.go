package workspace

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
)

type saveDirectory struct {
	file *os.File
	path string
}

func (d *saveDirectory) Close() error { return d.file.Close() }

func (s *Service) openPathDirectory(path string) (*saveDirectory, string, error) {
	relative, err := filepath.Rel(s.root, path)
	if err != nil || relative == ".." {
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
