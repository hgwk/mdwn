package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

func (s *Service) Duplicate(path string) (Document, error) {
	resolved, err := s.resolveMarkdown(path)
	if err != nil {
		return Document{}, err
	}
	content, err := os.ReadFile(resolved)
	if err != nil {
		return Document{}, err
	}
	extension := filepath.Ext(resolved)
	stem := strings.TrimSuffix(filepath.Base(resolved), extension)
	for index := 1; ; index++ {
		suffix := " copy"
		if index > 1 {
			suffix = fmt.Sprintf(" copy %d", index)
		}
		candidate := filepath.Join(filepath.Dir(resolved), stem+suffix+extension)
		file, createErr := os.OpenFile(candidate, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
		if errors.Is(createErr, os.ErrExist) {
			continue
		}
		if createErr != nil {
			return Document{}, createErr
		}
		if _, createErr = file.Write(content); createErr != nil {
			file.Close()
			os.Remove(candidate)
			return Document{}, createErr
		}
		if createErr = file.Close(); createErr != nil {
			return Document{}, createErr
		}
		return documentFrom(candidate, content), nil
	}
}

func (s *Service) Rename(path, requestedName string) (RenameResult, error) {
	resolved, info, err := s.entry(path)
	if err != nil {
		return RenameResult{}, err
	}
	name, err := validName(requestedName)
	if err != nil {
		return RenameResult{}, err
	}
	if !info.IsDir() {
		if filepath.Ext(name) == "" {
			name += filepath.Ext(resolved)
		}
		if !isMarkdown(name) {
			return RenameResult{}, errors.New("markdown files must use .md or .markdown")
		}
	}
	return s.moveResolved(resolved, filepath.Join(filepath.Dir(resolved), name), info.IsDir())
}

func (s *Service) CreateFolder(parent, requestedName string) (Snapshot, error) {
	directory, err := s.resolveWithinRoot(parent)
	if err != nil {
		return Snapshot{}, err
	}
	name, err := validName(requestedName)
	if err != nil {
		return Snapshot{}, err
	}
	if info, statErr := os.Stat(directory); statErr != nil || !info.IsDir() {
		return Snapshot{}, errors.New("parent is not a directory")
	}
	if err = os.Mkdir(filepath.Join(directory, name), 0o755); err != nil {
		return Snapshot{}, err
	}
	return s.Open(s.root)
}

func (s *Service) Move(path, targetFolder string) (RenameResult, error) {
	resolved, info, err := s.entry(path)
	if err != nil {
		return RenameResult{}, err
	}
	target, err := s.resolveWithinRoot(targetFolder)
	if err != nil {
		return RenameResult{}, err
	}
	targetInfo, err := os.Stat(target)
	if err != nil || !targetInfo.IsDir() {
		return RenameResult{}, errors.New("move target is not a directory")
	}
	if info.IsDir() {
		relative, relErr := filepath.Rel(resolved, target)
		if relErr == nil && relative != ".." && !strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
			return RenameResult{}, errors.New("a folder cannot be moved into itself")
		}
	}
	return s.moveResolved(resolved, filepath.Join(target, filepath.Base(resolved)), info.IsDir())
}

func (s *Service) Trash(path string) (TrashResult, error) {
	resolved, info, err := s.entry(path)
	if err != nil {
		return TrashResult{}, err
	}
	trash := s.trashRoot
	if trash == "" {
		home, homeErr := os.UserHomeDir()
		if homeErr != nil {
			return TrashResult{}, homeErr
		}
		trash = filepath.Join(home, ".Trash")
	}
	if stat, statErr := os.Stat(trash); statErr != nil || !stat.IsDir() {
		return TrashResult{}, errors.New("macOS Trash is unavailable")
	}
	destination := availableTrashPath(trash, filepath.Base(resolved))
	if err = os.Rename(resolved, destination); err != nil {
		return TrashResult{}, fmt.Errorf("move to Trash: %w", err)
	}
	snapshot, err := s.Open(s.root)
	return TrashResult{Workspace: snapshot, Path: resolved, IsDir: info.IsDir()}, err
}

func (s *Service) SetFinderLabel(path string, label int) (Snapshot, error) {
	resolved, _, err := s.entry(path)
	if err != nil {
		return Snapshot{}, err
	}
	if label < 0 || label > 7 {
		return Snapshot{}, errors.New("Finder label must be between 0 and 7")
	}
	if err = writeFinderLabel(resolved, label); err != nil {
		return Snapshot{}, err
	}
	return s.Open(s.root)
}

func (s *Service) SetFinderIcon(path, imagePath string) (Snapshot, error) {
	resolved, info, err := s.entry(path)
	if err != nil {
		return Snapshot{}, err
	}
	if !info.IsDir() {
		return Snapshot{}, errors.New("custom Finder icons can be set only on folders")
	}
	if err = writeFinderIcon(resolved, imagePath); err != nil {
		return Snapshot{}, err
	}
	return s.Open(s.root)
}

func (s *Service) ResetFinderIcon(path string) (Snapshot, error) {
	resolved, info, err := s.entry(path)
	if err != nil {
		return Snapshot{}, err
	}
	if !info.IsDir() {
		return Snapshot{}, errors.New("custom Finder icons can be reset only on folders")
	}
	if err = resetFinderIcon(resolved); err != nil {
		return Snapshot{}, err
	}
	return s.Open(s.root)
}

func (s *Service) entry(path string) (string, os.FileInfo, error) {
	resolved, err := s.resolveWithinRoot(path)
	if err != nil {
		return "", nil, err
	}
	if resolved == s.root {
		return "", nil, errors.New("the workspace root cannot be changed")
	}
	info, err := os.Stat(resolved)
	if err != nil {
		return "", nil, err
	}
	if !info.IsDir() && !isMarkdown(resolved) {
		return "", nil, errors.New("only markdown files and folders are supported")
	}
	return resolved, info, nil
}

func (s *Service) moveResolved(source, destination string, isDir bool) (RenameResult, error) {
	if source == destination {
		snapshot, err := s.Open(s.root)
		return RenameResult{Workspace: snapshot, OldPath: source, NewPath: destination, IsDir: isDir}, err
	}
	if _, err := os.Stat(destination); !errors.Is(err, os.ErrNotExist) {
		if err == nil {
			return RenameResult{}, errors.New("an item with that name already exists")
		}
		return RenameResult{}, err
	}
	if err := os.Rename(source, destination); err != nil {
		return RenameResult{}, err
	}
	snapshot, err := s.Open(s.root)
	return RenameResult{Workspace: snapshot, OldPath: source, NewPath: destination, IsDir: isDir}, err
}

func validName(requested string) (string, error) {
	name := strings.TrimSpace(requested)
	if name == "" || name == "." || name == ".." || strings.HasPrefix(name, ".") || filepath.Base(name) != name {
		return "", errors.New("name must be one visible file or folder name")
	}
	return name, nil
}

func availableTrashPath(trash, name string) string {
	extension := filepath.Ext(name)
	stem := strings.TrimSuffix(name, extension)
	for index := 0; ; index++ {
		candidate := filepath.Join(trash, name)
		if index > 0 {
			candidate = filepath.Join(trash, fmt.Sprintf("%s %d%s", stem, index, extension))
		}
		if _, err := os.Stat(candidate); errors.Is(err, os.ErrNotExist) {
			return candidate
		}
	}
}
