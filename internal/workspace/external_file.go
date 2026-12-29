package workspace

import (
	"os"
	"path/filepath"
	"strings"
)

func (s *Service) resolveExternalMarkdown(path string) (string, error) {
	if err := s.validateWorkspaceRoot(); err != nil {
		return "", err
	}
	absolute, err := filepath.Abs(path)
	if err != nil {
		return "", outsideWorkspaceRefusal(path)
	}
	real, err := filepath.EvalSymlinks(absolute)
	if err != nil {
		return "", externalFileRefusal(err, filepath.Base(absolute))
	}
	if !isMarkdown(real) {
		return "", notMarkdownRefusal(absolute)
	}
	relative, err := filepath.Rel(s.rootReal, real)
	if err != nil || relativeEscapesWorkspace(relative) {
		return "", outsideWorkspaceRefusal(absolute)
	}
	resolved, err := s.resolveMarkdown(filepath.Join(s.root, relative))
	if err != nil {
		return "", err
	}
	return resolved, nil
}

// ReadToCompare reads a document wherever it is, leaving the open folder as it
// is. One inside it comes under the path the folder lists it by, so the window
// knows it for the document it may have open.
func (s *Service) ReadToCompare(path string) (Document, error) {
	if s.root != "" {
		if resolved, err := s.resolveExternalMarkdown(path); err == nil {
			document, _, err := s.readResolvedDocument(resolved, externalFileRefusal)
			return document, err
		}
	}
	real, err := filepath.EvalSymlinks(path)
	if err != nil {
		return Document{}, externalFileRefusal(err, filepath.Base(path))
	}
	if !isMarkdown(real) {
		return Document{}, notMarkdownRefusal(path)
	}
	// Opening a named pipe would wait for a writer.
	if info, err := os.Lstat(real); err == nil && !info.Mode().IsRegular() {
		return Document{}, notARealEntryRefusal(filepath.Base(path))
	}
	directory, err := openStableDirectory(filepath.Dir(real), ".")
	if err != nil {
		return Document{}, externalFileRefusal(err, filepath.Base(path))
	}
	defer directory.Close()
	document, _, err := readDocumentIn(directory, filepath.Base(real), path, externalFileRefusal, false)
	return document, err
}

func relativeEscapesWorkspace(relative string) bool {
	return relative == ".." || strings.HasPrefix(relative, ".."+string(filepath.Separator))
}
