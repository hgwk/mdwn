package workspace

import (
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"unicode/utf8"
)

func (s *Service) OpenFile(path string) (OpenedFile, error) {
	if !isMarkdown(path) {
		return OpenedFile{}, notMarkdownRefusal(path)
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
	return readDocumentIn(directory, base, resolved, refuse, true)
}

// readDocumentIn reads the document named base inside a folder already opened
// through the checked path, so several documents of one folder share one open.
// Asking whether it could be saved tries opening it for writing, which a reader
// that only looks at the text - a search - has no use for.
func readDocumentIn(
	directory *saveDirectory, base, resolved string, refuse func(error, string) error, askSavable bool,
) (Document, string, error) {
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
		return Document{}, "", notTextRefusal(filepath.Base(resolved), data)
	}
	document := documentFrom(resolved, data)
	document.Identity = inspected.identity
	if !askSavable {
		return document, inspected.identity, nil
	}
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
	return fmt.Errorf("%q %w: it is %s and the limit is %s. Split it into smaller files, or use another editor",
		name, ErrTooLarge, megabytes(info.Size()), megabytes(MaxDocumentBytes))
}

// The refusal names the file's size and the limit in one sentence, so the two
// have to be able to differ. Rounded to whole megabytes they could not: the
// limit is exactly 64, so every file between 64.0 and 64.5 MiB was refused with
// "it is 64 MB and the limit is 64 MB" - and a file just over the limit is the
// one a reader meets it with. A tenth is enough to separate them, and the tenth
// is dropped when it is zero so ordinary sizes still read as whole numbers.
func megabytes(size int64) string {
	value := float64(size) / (1024 * 1024)
	if rounded := math.Round(value * 10); math.Mod(rounded, 10) == 0 {
		return fmt.Sprintf("%.0f MB", rounded/10)
	}
	return fmt.Sprintf("%.1f MB", value)
}
