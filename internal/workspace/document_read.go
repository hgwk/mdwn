package workspace

import (
	"errors"
	"fmt"
	"io"
	"path/filepath"
	"unicode/utf8"
)

func (s *Service) OpenFile(path string) (OpenedFile, error) {
	if !isMarkdown(path) {
		return OpenedFile{}, errors.New("only markdown documents are supported")
	}
	snapshot, err := s.Open(filepath.Dir(path))
	if err != nil {
		return OpenedFile{}, err
	}
	resolved, err := s.resolveMarkdown(path)
	if err != nil {
		return OpenedFile{}, err
	}
	document, identity, err := s.readResolvedDocument(resolved, externalFileRefusal)
	if err != nil {
		return OpenedFile{}, err
	}
	return OpenedFile{
		Workspace: snapshot, Document: document,
		WorkspaceIdentity: s.rootIdentity, DocumentIdentity: identity,
	}, nil
}

func (s *Service) Read(path string) (Document, error) {
	resolved, err := s.resolveMarkdown(path)
	if err != nil {
		return Document{}, err
	}
	document, _, err := s.readResolvedDocument(resolved, openRefusal)
	return document, err
}

func (s *Service) ReadExternalFile(
	path, expectedWorkspaceIdentity, expectedDocumentIdentity string,
) (Document, error) {
	resolved, err := s.resolveExternalMarkdown(path)
	if err != nil {
		return Document{}, err
	}
	if expectedWorkspaceIdentity != "" && expectedWorkspaceIdentity != s.rootIdentity {
		return Document{}, openedFileChangedRefusal(path)
	}
	document, identity, err := s.readResolvedDocument(resolved, openRefusal)
	if err != nil {
		return Document{}, err
	}
	if expectedDocumentIdentity != "" && expectedDocumentIdentity != identity {
		return Document{}, openedFileChangedRefusal(path)
	}
	return document, nil
}

// refuse says which vocabulary a failure is reported in. Read serves a document
// this workspace listed, so a missing one "is no longer in this workspace" - the
// phrase document-save-issue.ts classifies to raise the recovery banner. OpenFile
// serves a path handed over from outside, which may never have been in this
// workspace at all.
func (s *Service) readResolvedDocument(
	resolved string, refuse func(error, string) error,
) (Document, string, error) {
	directory, base, err := s.openPathDirectory(resolved)
	if err != nil {
		return Document{}, "", err
	}
	defer directory.Close()
	file, err := directory.openFile(base, false)
	if err != nil {
		return Document{}, "", refuse(err, base)
	}
	defer file.Close()
	inspected, identityErr := inspectOpenFile(file, false)
	inspected, identityErr = optionalIdentity(inspected, identityErr)
	if identityErr != nil {
		return Document{}, "", refuse(identityErr, base)
	}
	data, err := io.ReadAll(file)
	if err != nil {
		return Document{}, "", refuse(err, base)
	}
	if !utf8.Valid(data) {
		return Document{}, "", fmt.Errorf("%q %w", filepath.Base(resolved), ErrNotUTF8)
	}
	document := documentFrom(resolved, data)
	document.Identity = inspected.identity
	if info, statErr := file.Stat(); statErr == nil {
		document.ReadOnly = documentIsReadOnly(directory, base, file, info) || directoryIsReadOnly(directory)
	}
	return document, inspected.identity, nil
}
