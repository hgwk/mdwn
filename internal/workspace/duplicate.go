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

func (s *Service) Duplicate(path, expectedIdentity string) (DocumentMutationResult, error) {
	resolved, err := s.resolveMarkdown(path)
	if err != nil {
		return DocumentMutationResult{}, err
	}
	directory, base, err := s.openPathDirectory(resolved)
	if err != nil {
		return DocumentMutationResult{}, entryRefusal(err, filepath.Base(resolved))
	}
	defer directory.Close()
	inspectedSource, err := inspectEntryIdentity(directory, base)
	if err != nil {
		return DocumentMutationResult{}, entryRefusal(err, base)
	}
	if !s.expectedIdentityMatches(resolved, expectedIdentity, inspectedSource.identity) {
		return DocumentMutationResult{}, unverifiedEntryRefusal(resolved)
	}
	source, err := directory.openFile(base, false)
	if err != nil {
		return DocumentMutationResult{}, entryRefusal(err, base)
	}
	openedSource, identityErr := inspectOpenFile(source, false)
	if identityErr != nil || !s.expectedIdentityMatches(resolved, expectedIdentity, openedSource.identity) {
		_ = source.Close()
		return DocumentMutationResult{}, unverifiedEntryRefusal(resolved)
	}
	if tooLarge := refuseIfTooLarge(source, base); tooLarge != nil {
		_ = source.Close()
		return DocumentMutationResult{}, tooLarge
	}
	// Writable, whatever the document is, and read by nobody who could not read it.
	mode := os.FileMode(0o644)
	if info, statErr := source.Stat(); statErr == nil {
		mode = 0o600 | info.Mode().Perm()&0o044
	}
	content, readErr := io.ReadAll(source)
	closeErr := source.Close()
	if readErr != nil {
		return DocumentMutationResult{}, duplicateRefusal(base, "could not be read", readErr)
	}
	if closeErr != nil {
		return DocumentMutationResult{}, duplicateRefusal(base, "could not be closed after reading", closeErr)
	}
	if !utf8.Valid(content) {
		return DocumentMutationResult{}, notTextRefusal(base, content)
	}
	before, err := s.snapshotBeforeMutation()
	if err != nil {
		return DocumentMutationResult{}, err
	}
	if err = directory.ensureStable(); err != nil {
		return DocumentMutationResult{}, entryRefusal(err, base)
	}
	extension := filepath.Ext(base)
	stem := strings.TrimSuffix(base, extension)
	for index := 1; ; index++ {
		suffix := " copy"
		if index > 1 {
			suffix = fmt.Sprintf(" copy %d", index)
		}
		name := stem + suffix + extension
		file, createErr := directory.createFile(name, mode)
		if errors.Is(createErr, os.ErrExist) {
			continue
		}
		if createErr != nil {
			if errors.Is(createErr, errMutationApplied) {
				document := documentFrom(filepath.Join(filepath.Dir(resolved), name), nil)
				return s.finishCreatedDocument(before, document,
					func() (Snapshot, error) { return Snapshot{}, createErr }), nil
			}
			return DocumentMutationResult{}, entryRefusal(createErr, name)
		}
		created, identityErr := inspectOpenFile(file, false)
		if identityErr != nil {
			created = inspectedEntry{}
		}
		if _, createErr = file.Write(content); createErr != nil {
			failure := discardDuplicate(directory, file, name, createErr)
			if remaining, ok := remainingDuplicateDocument(directory, resolved, name, created.identity); ok {
				remaining.Identity = created.identity
				return s.finishCreatedDocument(before, remaining,
					func() (Snapshot, error) { return Snapshot{}, failure }, created.identity), nil
			}
			return DocumentMutationResult{}, failure
		}
		s.knowOwnWrite(filepath.Join(filepath.Dir(resolved), name), directory, file)
		if createErr = file.Close(); createErr != nil {
			failure := discardDuplicate(directory, nil, name, createErr)
			if remaining, ok := remainingDuplicateDocument(directory, resolved, name, created.identity); ok {
				remaining.Identity = created.identity
				return s.finishCreatedDocument(before, remaining,
					func() (Snapshot, error) { return Snapshot{}, failure }, created.identity), nil
			}
			return DocumentMutationResult{}, failure
		}
		document := documentFrom(filepath.Join(filepath.Dir(resolved), name), content)
		document.Identity = created.identity
		if createErr = directory.ensureStable(); createErr != nil {
			return s.finishCreatedDocument(before, document,
				func() (Snapshot, error) { return Snapshot{}, createErr }, created.identity), nil
		}
		return s.finishCreatedDocument(before, document, s.snapshot, created.identity), nil
	}
}

func remainingDuplicateDocument(
	directory *saveDirectory, sourcePath, name, expectedIdentity string,
) (Document, bool) {
	if expectedIdentity == "" {
		return Document{}, false
	}
	file, err := directory.openFile(name, false)
	if err != nil {
		return Document{}, false
	}
	opened, identityErr := inspectOpenFile(file, false)
	if identityErr != nil || opened.identity != expectedIdentity {
		_ = file.Close()
		return Document{}, false
	}
	data, readErr := io.ReadAll(file)
	closeErr := file.Close()
	if readErr != nil || closeErr != nil || !utf8.Valid(data) {
		return Document{}, false
	}
	return documentFrom(filepath.Join(filepath.Dir(sourcePath), name), data), true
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
