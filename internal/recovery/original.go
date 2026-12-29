package recovery

import (
	"errors"
	"os"
	"syscall"
	"unicode/utf8"

	"MDWN/internal/workspace"
)

// Original is the document a copy was made from, as it is on disk now.
type Original struct {
	Content  string `json:"content"`
	Readable bool   `json:"readable"`
	Missing  bool   `json:"missing"`
}

// Original reads that document for a comparison. It may be in a folder that is
// not the open one, so it is read by its path, and only when it is an ordinary
// file of a size MDWN opens.
func (s *Store) Original(id string) (Original, error) {
	path, err := s.originalPath(id)
	if err != nil {
		return Original{}, err
	}
	info, err := os.Lstat(path)
	if errors.Is(err, os.ErrNotExist) || errors.Is(err, syscall.ENOTDIR) {
		return Original{Missing: true}, nil
	}
	if err != nil || !info.Mode().IsRegular() || info.Size() > workspace.MaxDocumentBytes {
		return Original{}, nil
	}
	content, err := os.ReadFile(path)
	if err != nil || !utf8.Valid(content) {
		return Original{}, nil
	}
	return Original{Content: string(content), Readable: true}, nil
}

// originalPath holds the lock for the copy only: the document can be on a drive
// that does not answer, and an edit being kept must not wait for it.
func (s *Store) originalPath(id string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	file, err := s.pathOf(id)
	if err != nil {
		return "", err
	}
	data, err := os.ReadFile(file)
	if err != nil {
		return "", withoutPath(err)
	}
	copy, err := decode(data)
	return copy.Path, err
}
