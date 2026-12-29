package recovery

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
)

const (
	baseExtension = ".base"
	// Two texts of this size are what putting both changes in one is for. A
	// larger document gets its copy as any other does, without the text it began
	// from, so what is kept of it is never twice its size.
	maxBaseBytes = 2 << 20
)

// keepBase writes the text an edit began from beside its copy. It is in a file
// of its own because it does not change while the edit goes on, and the copy is
// written again every few seconds. The copy is the reader's text and this is
// not, so failing here costs only the offer to keep both changes.
func (s *Store) keepBase(id string, edit Edit) {
	if edit.Base == nil {
		return
	}
	path := s.basePath(id)
	if len(*edit.Base) > maxBaseBytes || checksum([]byte(*edit.Base)) != edit.Version {
		_ = os.Remove(path)
		return
	}
	_ = s.replace(path, []byte(*edit.Base))
}

// baseOf is the text the copy began from, when it is there whole. A document's
// version is the checksum of its text, which tells it from one of another
// version and from one cut short.
func (s *Store) baseOf(id string, copy Copy) *string {
	data, err := os.ReadFile(s.basePath(id))
	if err != nil || checksum(data) != copy.Version {
		return nil
	}
	base := string(data)
	return &base
}

// leftBehind is a base whose copy is gone, removed by an MDWN that knew of none.
func (s *Store) leftBehind(entry os.DirEntry) bool {
	name := entry.Name()
	id := strings.TrimSuffix(name, baseExtension)
	if id == name || !validID.MatchString(id) || !isOld(entry) {
		return false
	}
	_, err := os.Lstat(filepath.Join(s.dir, id+extension))
	return errors.Is(err, os.ErrNotExist)
}

func (s *Store) basePath(id string) string {
	return filepath.Join(s.dir, id+baseExtension)
}
