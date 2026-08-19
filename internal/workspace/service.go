package workspace

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

var ErrConflict = errors.New("document changed on disk")

type Service struct {
	root      string
	trashRoot string
}

func NewService() *Service {
	return &Service{}
}

func (s *Service) Open(path string) (Snapshot, error) {
	root, err := filepath.Abs(path)
	if err != nil {
		return Snapshot{}, err
	}
	info, err := os.Stat(root)
	if err != nil {
		return Snapshot{}, err
	}
	if !info.IsDir() {
		return Snapshot{}, fmt.Errorf("workspace is not a directory: %s", root)
	}

	tree, err := scanDirectory(root, root)
	if err != nil {
		return Snapshot{}, err
	}
	s.root = root
	return Snapshot{Name: filepath.Base(root), Path: root, Tree: tree}, nil
}

func (s *Service) OpenFile(path string) (OpenedFile, error) {
	if !isMarkdown(path) {
		return OpenedFile{}, errors.New("only markdown documents are supported")
	}
	snapshot, err := s.Open(filepath.Dir(path))
	if err != nil {
		return OpenedFile{}, err
	}
	document, err := s.Read(path)
	if err != nil {
		return OpenedFile{}, err
	}
	return OpenedFile{Workspace: snapshot, Document: document}, nil
}

func (s *Service) Read(path string) (Document, error) {
	resolved, err := s.resolveMarkdown(path)
	if err != nil {
		return Document{}, err
	}
	data, err := os.ReadFile(resolved)
	if err != nil {
		return Document{}, err
	}
	return documentFrom(resolved, data), nil
}

func (s *Service) Save(path, content, expectedVersion string) (Document, error) {
	resolved, err := s.resolveMarkdown(path)
	if err != nil {
		return Document{}, err
	}
	current, err := os.ReadFile(resolved)
	if err != nil {
		return Document{}, err
	}
	if expectedVersion != "" && versionOf(current) != expectedVersion {
		return Document{}, ErrConflict
	}

	temporary, err := os.CreateTemp(filepath.Dir(resolved), ".mdwn-save-*")
	if err != nil {
		return Document{}, err
	}
	temporaryPath := temporary.Name()
	defer os.Remove(temporaryPath)
	if _, err = temporary.WriteString(content); err != nil {
		temporary.Close()
		return Document{}, err
	}
	if err = temporary.Sync(); err != nil {
		temporary.Close()
		return Document{}, err
	}
	if err = temporary.Close(); err != nil {
		return Document{}, err
	}
	if err = os.Rename(temporaryPath, resolved); err != nil {
		return Document{}, err
	}
	return documentFrom(resolved, []byte(content)), nil
}

func (s *Service) Create(parent, name string) (Document, error) {
	// Only a Markdown suffix counts as an extension. "2026-08-19.notes" is a
	// name with a dot in it, not a file type.
	if !isMarkdown(name) {
		name += ".md"
	}
	// The tree hides dot-leading entries, so creating one would hand back a
	// document the reader can never find again.
	if strings.HasPrefix(filepath.Base(name), ".") {
		return Document{}, errors.New("names starting with a dot are hidden and cannot be created here")
	}
	path, err := s.resolveMarkdown(filepath.Join(parent, name))
	if err != nil {
		return Document{}, err
	}
	file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		if errors.Is(err, os.ErrExist) {
			return Document{}, fmt.Errorf("%q already exists", filepath.Base(path))
		}
		return Document{}, err
	}
	if err = file.Close(); err != nil {
		return Document{}, err
	}
	return documentFrom(path, nil), nil
}

func (s *Service) resolveMarkdown(path string) (string, error) {
	resolved, err := s.resolveWithinRoot(path)
	if err != nil {
		return "", err
	}
	if !isMarkdown(resolved) {
		return "", errors.New("only markdown documents are supported")
	}
	return resolved, nil
}

func (s *Service) resolveWithinRoot(path string) (string, error) {
	if s.root == "" {
		return "", errors.New("no workspace is open")
	}
	resolved, err := filepath.Abs(path)
	if err != nil {
		return "", err
	}
	relative, err := filepath.Rel(s.root, resolved)
	if err != nil || relative == ".." || strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
		return "", errors.New("path is outside the workspace")
	}
	return resolved, nil
}

func documentFrom(path string, content []byte) Document {
	return Document{Path: path, Name: filepath.Base(path), Content: string(content), Version: versionOf(content)}
}

func versionOf(content []byte) string {
	return fmt.Sprintf("%x", sha256.Sum256(content))
}

func isMarkdown(path string) bool {
	extension := strings.ToLower(filepath.Ext(path))
	return extension == ".md" || extension == ".markdown"
}

// Dependency trees are enormous and never hold the user's own writing, so the
// workspace scan does not descend into them.
var skippedDirectories = map[string]struct{}{
	"node_modules": {},
	"vendor":       {},
}

func scanDirectory(root, directory string) ([]Entry, error) {
	dirEntries, err := os.ReadDir(directory)
	if err != nil {
		return nil, err
	}
	entries := make([]Entry, 0, len(dirEntries))
	for _, item := range dirEntries {
		if strings.HasPrefix(item.Name(), ".") {
			continue
		}
		if _, skipped := skippedDirectories[item.Name()]; skipped && item.IsDir() {
			continue
		}
		path := filepath.Join(directory, item.Name())
		relative, _ := filepath.Rel(root, path)
		if item.IsDir() {
			// A directory we cannot read still exists. Dropping it would tell
			// the reader their files are gone; listing it empty tells the
			// truth and leaves the reason to the filesystem.
			children, childErr := scanDirectory(root, path)
			if childErr != nil {
				children = nil
			}
			entries = append(entries, Entry{Name: item.Name(), Path: path, Relative: relative, IsDir: true, Label: finderLabel(path), Children: children})
		} else if isMarkdown(path) {
			entries = append(entries, Entry{Name: item.Name(), Path: path, Relative: relative, Label: finderLabel(path)})
		}
	}
	sort.Slice(entries, func(i, j int) bool {
		if entries[i].IsDir != entries[j].IsDir {
			return entries[i].IsDir
		}
		return strings.ToLower(entries[i].Name) < strings.ToLower(entries[j].Name)
	})
	return entries, nil
}
