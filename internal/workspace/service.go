package workspace

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"unicode/utf8"
)

var ErrConflict = errors.New("changed on disk since it was opened")

// ErrRecreated is the compare-and-create refusal: a document was restored after
// going missing, but something now exists at that path. It wraps the phrase the
// frontend matches on so the same recovery prompt is offered, while saying what
// actually happened rather than claiming the reader's document changed.
var ErrRecreated = fmt.Errorf("%w: a file exists there again", ErrConflict)
var ErrMissing = errors.New("is no longer on disk")
var ErrReadOnly = errors.New("is read-only")

// ErrLocked reports that another program holds the file. Waiting for it
// indefinitely would strand the document: the pending save is reused for every
// later attempt, and closing, duplicating, renaming, moving and trashing all
// settle the buffer first, so they would wait on it too.
var ErrLocked = errors.New("is open in another program")

// ErrWorkspaceMissing separates a folder that is gone, which the caller should
// forget, from one that is merely unreachable right now - an unmounted drive or
// a sleeping share - which it should keep.
var ErrWorkspaceMissing = errors.New("workspace folder is missing")

// ErrSelectionCancelled reports that the reader dismissed a native picker.
// Nothing went wrong, so the frontend suppresses it rather than showing a
// banner - which is why it needs to be one recognisable phrase and not any
// error that happens to contain the word "cancel".
var ErrSelectionCancelled = errors.New("selection cancelled")

// ErrNotUTF8 refuses a file MDWN cannot carry without damaging it. A document's
// bytes reach the reader as a JSON string, and encoding/json replaces anything
// that is not valid UTF-8 with U+FFFD, so the original byte is gone before the
// editor ever sees it and the first autosave writes the replacement over the
// file. Refusing to open it is what keeps those bytes intact.
var ErrNotUTF8 = errors.New("is not UTF-8 text, so MDWN cannot work with it without changing the file")

type Service struct {
	root      string
	rootReal  string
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
	realRoot, err := filepath.EvalSymlinks(root)
	if err != nil {
		return Snapshot{}, workspaceRefusal(err, root)
	}
	info, err := os.Stat(root)
	if err != nil {
		return Snapshot{}, workspaceRefusal(err, root)
	}
	if !info.IsDir() {
		// Not transient and never going to become a workspace, so the caller
		// should forget it exactly as it forgets a folder that is gone.
		return Snapshot{}, fmt.Errorf("%w: %s is not a folder", ErrWorkspaceMissing, filepath.Base(root))
	}

	tree, err := scanDirectory(root, root)
	if err != nil {
		return Snapshot{}, workspaceRefusal(err, root)
	}
	s.root = root
	s.rootReal = realRoot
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
	directory, base, err := s.openPathDirectory(resolved)
	if err != nil {
		return Document{}, err
	}
	defer directory.Close()
	file, err := directory.openFile(base, false)
	if err != nil {
		// openat returns a bare errno, so without this the reader is told only
		// "no such file or directory" with nothing to say which document.
		return Document{}, entryRefusal(err, base)
	}
	defer file.Close()
	data, err := io.ReadAll(file)
	if err != nil {
		return Document{}, entryRefusal(err, base)
	}
	if !utf8.Valid(data) {
		return Document{}, fmt.Errorf("%q %w", filepath.Base(resolved), ErrNotUTF8)
	}
	document := documentFrom(resolved, data)
	// Saving replaces the file through an atomic rename, so report native
	// read-only markers and ACL denials before the first attempted save - and
	// the folder too, since the rename needs a temporary file beside the
	// document and a folder that takes no new entries stops the save just as
	// surely as a read-only document does.
	if info, statErr := file.Stat(); statErr == nil {
		document.ReadOnly = documentIsReadOnly(directory, base, file, info) || !directoryAcceptsAnEntry(directory)
	}
	return document, nil
}

func (s *Service) Create(parent, name string) (Document, error) {
	name, err := validName(name)
	if err != nil {
		return Document{}, err
	}
	// Only a Markdown suffix counts as an extension. "2026-08-19.notes" is a
	// name with a dot in it, not a file type.
	if !isMarkdown(name) {
		name += ".md"
	}
	path, err := s.resolveMarkdown(filepath.Join(parent, name))
	if err != nil {
		return Document{}, err
	}
	directory, base, err := s.openPathDirectory(path)
	if err != nil {
		return Document{}, err
	}
	defer directory.Close()
	file, err := directory.createFile(base, 0o644)
	if err != nil {
		return Document{}, entryRefusal(err, base)
	}
	if err = file.Close(); err != nil {
		return Document{}, entryRefusal(err, base)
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
	absolute, err := filepath.Abs(path)
	if err != nil {
		return "", err
	}
	relative, err := filepath.Rel(s.root, absolute)
	if err != nil || relative == ".." || strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
		return "", errors.New("path is outside the workspace")
	}
	if err = rejectSymlinkComponents(s.root, relative); err != nil {
		return "", err
	}
	return absolute, nil
}

// rejectSymlinkComponents makes the file tree and operations agree: symbolic
// links below the workspace root are neither displayed nor followed. The final
// component may be absent for an exclusive create.
func rejectSymlinkComponents(root, relative string) error {
	current := root
	parts := strings.Split(filepath.Clean(relative), string(filepath.Separator))
	for index, part := range parts {
		if part == "." || part == "" {
			continue
		}
		current = filepath.Join(current, part)
		info, err := os.Lstat(current)
		if errors.Is(err, os.ErrNotExist) && index == len(parts)-1 {
			return nil
		}
		if err != nil {
			// os.Lstat reports the absolute path it walked to, which is exactly
			// what must not reach the reader. Name the component instead.
			return entryRefusal(err, part)
		}
		if info.Mode()&os.ModeSymlink != 0 {
			return errors.New("symbolic links are not supported")
		}
	}
	return nil
}

func workspaceRefusal(err error, root string) error {
	name := filepath.Base(filepath.Clean(root))
	if name == "." || name == string(filepath.Separator) || name == filepath.VolumeName(root) {
		name = "selected folder"
	}
	if errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("%w: %s", ErrWorkspaceMissing, name)
	}
	if errors.Is(err, os.ErrPermission) {
		return fmt.Errorf("workspace %q cannot be opened: %w", name, os.ErrPermission)
	}
	// Do not wrap arbitrary filesystem failures here. PathError and LinkError
	// carry absolute paths, and custom filesystem errors may embed one in text.
	return fmt.Errorf("workspace %q could not be opened", name)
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
		if item.Type()&os.ModeSymlink != 0 {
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
