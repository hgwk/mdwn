package workspace

import (
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"
)

func (s *Service) Duplicate(path string) (Document, error) {
	resolved, err := s.resolveMarkdown(path)
	if err != nil {
		return Document{}, err
	}
	directory, base, err := s.openPathDirectory(resolved)
	if err != nil {
		return Document{}, entryRefusal(err, filepath.Base(resolved))
	}
	defer directory.Close()
	source, err := directory.openFile(base, false)
	if err != nil {
		return Document{}, entryRefusal(err, base)
	}
	content, readErr := io.ReadAll(source)
	closeErr := source.Close()
	if readErr != nil {
		return Document{}, duplicateRefusal(base, "could not be read", readErr)
	}
	if closeErr != nil {
		return Document{}, duplicateRefusal(base, "could not be closed after reading", closeErr)
	}
	if !utf8.Valid(content) {
		return Document{}, fmt.Errorf("%q %w", base, ErrNotUTF8)
	}
	extension := filepath.Ext(base)
	stem := strings.TrimSuffix(base, extension)
	for index := 1; ; index++ {
		suffix := " copy"
		if index > 1 {
			suffix = fmt.Sprintf(" copy %d", index)
		}
		name := stem + suffix + extension
		file, createErr := directory.createFile(name, 0o644)
		if errors.Is(createErr, os.ErrExist) {
			continue
		}
		if createErr != nil {
			return Document{}, entryRefusal(createErr, name)
		}
		if _, createErr = file.Write(content); createErr != nil {
			return Document{}, discardDuplicate(directory, file, name, createErr)
		}
		if createErr = file.Close(); createErr != nil {
			return Document{}, discardDuplicate(directory, nil, name, createErr)
		}
		return documentFrom(filepath.Join(filepath.Dir(resolved), name), content), nil
	}
}

func discardDuplicate(directory *saveDirectory, file *os.File, name string, cause error) error {
	failures := []error{duplicateRefusal(name, "could not be written", cause)}
	if file != nil {
		if err := file.Close(); err != nil {
			failures = append(failures, duplicateRefusal(name, "partial copy could not be closed", err))
		}
	}
	if err := directory.remove(name); err != nil && !errors.Is(err, os.ErrNotExist) {
		failures = append(failures, duplicateRefusal(name, "partial copy could not be removed", err))
	}
	return errors.Join(failures...)
}

func duplicateRefusal(name, action string, err error) error {
	return fmt.Errorf("%q %s: %w", name, action, bareCause(err))
}
