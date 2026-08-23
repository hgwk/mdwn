package workspace

import (
	"errors"
	"fmt"
	"io"
	"os"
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
	if err = refuseIfTooLarge(file, filepath.Base(resolved)); err != nil {
		return Document{}, "", err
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

// refuseIfTooLarge asks the open handle, not the path, so the size belongs to
// the file being read and not to whatever the name pointed at a moment ago.
func refuseIfTooLarge(file *os.File, name string) error {
	info, err := file.Stat()
	if err != nil {
		// A handle that cannot be stat'd is reported by the caller's own
		// vocabulary when the read fails; guessing "too large" here would name
		// the wrong reason.
		return nil
	}
	if info.Size() <= MaxDocumentBytes {
		return nil
	}
	return fmt.Errorf("%q %w: it is %s and the limit is %s",
		name, ErrTooLarge, megabytes(info.Size()), megabytes(MaxDocumentBytes))
}

func megabytes(size int64) string {
	return fmt.Sprintf("%.0f MB", float64(size)/(1024*1024))
}
