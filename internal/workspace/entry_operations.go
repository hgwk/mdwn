package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"
)

// entryRefusal keeps MDWN's absolute paths out of anything the reader sees and
// names the item that could not be changed.
func entryRefusal(err error, name string) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, os.ErrExist):
		return fmt.Errorf("%q already exists", name)
	case errors.Is(err, os.ErrNotExist):
		return fmt.Errorf("%q is no longer in this workspace", name)
	case errors.Is(err, os.ErrPermission):
		return fmt.Errorf("%q cannot be created here", name)
	}
	return fmt.Errorf("%q could not be used: %w", name, bareCause(err))
}

// bareCause drops the paths a filesystem error prints and keeps the part that
// says what went wrong. os.PathError carries one absolute path and os.LinkError
// carries two, and neither may reach the reader.
func bareCause(err error) error {
	var linkError *os.LinkError
	if errors.As(err, &linkError) {
		return linkError.Err
	}
	var pathError *os.PathError
	if errors.As(err, &pathError) {
		return pathError.Err
	}
	return err
}

func (s *Service) Duplicate(path string) (Document, error) {
	resolved, err := s.resolveMarkdown(path)
	if err != nil {
		return Document{}, err
	}
	content, err := os.ReadFile(resolved)
	if err != nil {
		return Document{}, entryRefusal(err, filepath.Base(resolved))
	}
	// Read refuses these bytes, so this door has to as well - and before
	// creating anything, so a refused duplicate leaves no file behind. Passing
	// them on would hand back replacement characters carrying the original
	// bytes' hash, which matches the file and so lets the next save through.
	if !utf8.Valid(content) {
		return Document{}, fmt.Errorf("%q %w", filepath.Base(resolved), ErrNotUTF8)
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
			return Document{}, entryRefusal(createErr, filepath.Base(candidate))
		}
		if _, createErr = file.Write(content); createErr != nil {
			return Document{}, discardDuplicate(file, candidate, createErr)
		}
		if createErr = file.Close(); createErr != nil {
			return Document{}, discardDuplicate(nil, candidate, createErr)
		}
		return documentFrom(candidate, content), nil
	}
}

func discardDuplicate(file *os.File, path string, cause error) error {
	var cleanupErrors []error
	if file != nil {
		if err := file.Close(); err != nil {
			cleanupErrors = append(cleanupErrors, fmt.Errorf("close partial duplicate: %w", err))
		}
	}
	if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		cleanupErrors = append(cleanupErrors, fmt.Errorf("remove partial duplicate: %w", err))
	}
	return errors.Join(append([]error{cause}, cleanupErrors...)...)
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
		return Snapshot{}, entryRefusal(err, name)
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
	if s.trashRoot != "" {
		err = moveToConfiguredTrash(resolved, s.trashRoot)
	} else {
		err = moveToSystemTrash(resolved)
	}
	if err != nil {
		return TrashResult{}, err
	}
	snapshot, err := s.Open(s.root)
	return TrashResult{Workspace: snapshot, Path: resolved, IsDir: info.IsDir()}, err
}

func (s *Service) TrashSupport() TrashSupport {
	if s.trashRoot != "" {
		return TrashSupport{Supported: true, Platform: "test", DisplayName: "Trash", Recoverable: true}
	}
	return systemTrashSupport()
}

func moveToConfiguredTrash(source, trash string) error {
	if stat, err := os.Stat(trash); err != nil || !stat.IsDir() {
		return errors.New("configured Trash is unavailable")
	}
	name := filepath.Base(source)
	extension := filepath.Ext(name)
	stem := strings.TrimSuffix(name, extension)
	for index := 0; ; index++ {
		candidate := filepath.Join(trash, name)
		if index > 0 {
			candidate = filepath.Join(trash, fmt.Sprintf("%s %d%s", stem, index, extension))
		}
		err := renameNoReplace(source, candidate)
		if errors.Is(err, os.ErrExist) {
			continue
		}
		if err != nil {
			return fmt.Errorf("%q could not be moved to Trash: %w", name, bareCause(err))
		}
		return nil
	}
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
		return "", nil, entryRefusal(err, filepath.Base(resolved))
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
	if err := renameNoReplace(source, destination); err != nil {
		if errors.Is(err, os.ErrExist) {
			return RenameResult{}, errors.New("an item with that name already exists")
		}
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
