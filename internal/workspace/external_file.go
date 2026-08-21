package workspace

import (
	"errors"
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
		return "", errors.New("only markdown documents are supported")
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

func relativeEscapesWorkspace(relative string) bool {
	return relative == ".." || strings.HasPrefix(relative, ".."+string(filepath.Separator))
}
