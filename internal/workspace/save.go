package workspace

import (
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
)

type saveSource struct {
	file    *os.File
	info    os.FileInfo
	content []byte
}

func (s *Service) Save(path, content, expectedVersion string) (Document, error) {
	resolved, err := s.resolveMarkdown(path)
	if err != nil {
		return Document{}, err
	}
	source, err := openSaveSource(resolved)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return Document{}, err
	}
	if source != nil {
		defer source.file.Close()
		if err = lockForSave(source.file); err != nil {
			return Document{}, err
		}
		defer unlockForSave(source.file)
		if expectedVersion != "" && versionOf(source.content) != expectedVersion {
			return Document{}, ErrConflict
		}
	} else if expectedVersion != "" {
		return Document{}, ErrMissing
	}

	// An atomic rename only needs a writable directory, so it would happily
	// replace a file the reader marked read-only. Honour the mark instead.
	if source != nil && source.info.Mode().Perm()&0o200 == 0 {
		return Document{}, fmt.Errorf("%q is %w", filepath.Base(resolved), ErrReadOnly)
	}

	temporary, err := writeSaveCandidate(resolved, content, source)
	if err != nil {
		return Document{}, saveRefusal(err, resolved)
	}
	defer os.Remove(temporary)
	if err = verifySaveSource(resolved, source); err != nil {
		return Document{}, err
	}
	if err = os.Rename(temporary, resolved); err != nil {
		return Document{}, saveRefusal(err, resolved)
	}
	if err = syncDirectory(filepath.Dir(resolved)); err != nil {
		return Document{}, err
	}
	return documentFrom(resolved, []byte(content)), nil
}

func openSaveSource(path string) (*saveSource, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	info, err := file.Stat()
	if err != nil {
		file.Close()
		return nil, err
	}
	content, err := io.ReadAll(file)
	if err != nil {
		file.Close()
		return nil, err
	}
	return &saveSource{file: file, info: info, content: content}, nil
}

func writeSaveCandidate(path, content string, source *saveSource) (string, error) {
	file, err := os.CreateTemp(filepath.Dir(path), ".mdwn-save-*")
	if err != nil {
		return "", err
	}
	temporary := file.Name()
	ok := false
	defer func() {
		_ = file.Close()
		if !ok {
			_ = os.Remove(temporary)
		}
	}()
	if _, err = file.WriteString(content); err != nil {
		return "", err
	}
	if source != nil {
		if err = file.Chmod(source.info.Mode()); err != nil {
			return "", err
		}
		if err = copySaveMetadata(path, temporary); err != nil {
			return "", err
		}
	}
	if err = file.Sync(); err != nil {
		return "", err
	}
	if err = file.Close(); err != nil {
		return "", err
	}
	ok = true
	return temporary, nil
}

func verifySaveSource(path string, source *saveSource) error {
	if source == nil {
		if _, err := os.Lstat(path); errors.Is(err, os.ErrNotExist) {
			return nil
		} else if err != nil {
			return err
		}
		return ErrConflict
	}
	current, err := openSaveSource(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return ErrMissing
		}
		return err
	}
	defer current.file.Close()
	if !os.SameFile(source.info, current.info) || versionOf(source.content) != versionOf(current.content) {
		return ErrConflict
	}
	return nil
}

func syncDirectory(path string) error {
	directory, err := os.Open(path)
	if err != nil {
		return err
	}
	defer directory.Close()
	return directory.Sync()
}

// saveRefusal keeps the temporary file MDWN writes behind an atomic save out
// of anything the reader sees, and says what to do about a locked file.
func saveRefusal(err error, resolved string) error {
	if errors.Is(err, os.ErrPermission) {
		return fmt.Errorf("%q cannot be written here", filepath.Base(resolved))
	}
	return err
}
