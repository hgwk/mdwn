package workspace

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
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

// MaxDocumentBytes is the largest document MDWN will open. A document is read
// whole into Go, re-encoded as a JSON string to cross the bridge, and then held
// again by the editor, so the cost is several times the file. Measured: 32 MB
// costs 160 MB of Go heap and 244ms, 128 MB costs 661 MB and 1.1s - before the
// frontend takes its copy. 64 MB is the last size where MDWN keeps answering.
const MaxDocumentBytes = 64 * 1024 * 1024

// ErrTooLarge refuses a document MDWN cannot hold. Reading it anyway would take
// the window down and lose every unsaved edit in the other open documents; the
// refused file itself is never written, so its text stays exactly as it was.
var ErrTooLarge = errors.New("is larger than MDWN can open")

type Service struct {
	root            string
	rootReal        string
	rootInfo        os.FileInfo
	rootIdentity    string
	lastSnapshot    Snapshot
	identityLineage map[string]entryIdentityLineage
	known           map[string]knownDocument // by path; see noteOutsideChanges
	left            []leftFolder             // open before this one, latest last
	saved           os.FileInfo              // see LastSaved
	afterSaveCommit func()
	replaced        func(path string, before []byte, modified time.Time, after []byte)
	trashRoot       string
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
	info, err := os.Stat(realRoot)
	if err != nil {
		return Snapshot{}, workspaceRefusal(err, root)
	}
	if !info.IsDir() {
		// This path exists and is definitively not a workspace. Unlike ENOENT,
		// it cannot be an external volume that merely has not mounted yet.
		return Snapshot{}, fmt.Errorf("%w: %q is not a folder", ErrWorkspaceMissing, filepath.Base(root))
	}
	rootDirectory, err := openStableDirectory(realRoot, ".")
	if err != nil {
		return Snapshot{}, workspaceRefusal(err, root)
	}
	defer rootDirectory.Close()
	stableInfo, err := rootDirectory.file.Stat()
	if err != nil {
		return Snapshot{}, workspaceRefusal(err, root)
	}
	if !os.SameFile(info, stableInfo) {
		return Snapshot{}, workspaceReplacedRefusal(root)
	}
	info = stableInfo
	rootIdentity := ""
	if inspected, identityErr := inspectOpenFile(rootDirectory.file, true); identityErr == nil {
		rootIdentity = inspected.identity
	} else if !errors.Is(identityErr, errStableEntryIdentityUnavailable) {
		return Snapshot{}, workspaceRefusal(identityErr, root)
	}

	tree, skippedLinks, unreadableFolders, skippedEntries, scanErr := scanStableWorkspace(root, realRoot, info, rootIdentity, rootDirectory)
	if identityErr := validateRootIdentity(root, realRoot, info); identityErr != nil {
		return Snapshot{}, identityErr
	}
	if scanErr != nil {
		return Snapshot{}, workspaceScanRefusal(scanErr, root)
	}
	s.leave()
	s.root = root
	s.rootReal = realRoot
	s.rootInfo = info
	s.rootIdentity = rootIdentity
	s.identityLineage = nil
	s.comeBack()
	s.noteOutsideChanges(tree)
	snapshot := Snapshot{
		Name: filepath.Base(root), Path: root, Tree: tree,
		Identity: rootIdentity, SkippedLinks: skippedLinks, UnreadableFolders: unreadableFolders,
		SkippedEntries: skippedEntries,
	}
	s.rememberSnapshot(snapshot)
	return snapshot, nil
}

// Create makes an empty document in parent. A name written as a path puts it in
// that folder, made first where it is missing: the reader named the folder, so
// whichever one has the name now is the one meant.
func (s *Service) Create(parent, name string) (DocumentMutationResult, error) {
	parent, name, err := s.folderNamedIn(parent, name)
	if err != nil {
		return DocumentMutationResult{}, err
	}
	// Only a Markdown suffix counts as an extension. "2026-08-19.notes" is a
	// name with a dot in it, not a file type.
	if !isMarkdown(name) {
		name += ".md"
	}
	path, err := s.resolveMarkdown(filepath.Join(parent, name))
	if err != nil {
		return DocumentMutationResult{}, err
	}
	directory, base, err := s.openPathDirectory(path)
	if err != nil {
		return DocumentMutationResult{}, err
	}
	defer directory.Close()
	if err = directory.ensureStable(); err != nil {
		return DocumentMutationResult{}, entryRefusal(err, base)
	}
	before, err := s.snapshotBeforeMutation()
	if err != nil {
		return DocumentMutationResult{}, err
	}
	if err = directory.ensureStable(); err != nil {
		return DocumentMutationResult{}, entryRefusal(err, base)
	}
	file, err := directory.createFile(base, 0o644)
	if err != nil {
		if errors.Is(err, errMutationApplied) {
			document := documentFrom(path, nil)
			return s.finishCreatedDocument(before, document,
				func() (Snapshot, error) { return Snapshot{}, err }), nil
		}
		return DocumentMutationResult{}, entryRefusal(err, base)
	}
	document := documentFrom(path, nil)
	created, identityErr := inspectOpenFile(file, false)
	if identityErr != nil {
		created = inspectedEntry{}
	}
	document.Identity = created.identity
	s.knowOwnWrite(path, directory, file)
	if err = file.Close(); err != nil {
		result := s.finishCreatedDocument(before, document,
			func() (Snapshot, error) { return Snapshot{}, entryRefusal(err, base) }, created.identity)
		return result, nil
	}
	if err = directory.ensureStable(); err != nil {
		return s.finishCreatedDocument(before, document,
			func() (Snapshot, error) { return Snapshot{}, err }, created.identity), nil
	}
	return s.finishCreatedDocument(before, document, s.snapshot, created.identity), nil
}

func (s *Service) resolveMarkdown(path string) (string, error) {
	resolved, err := s.resolveWithinRoot(path)
	if err != nil {
		return "", err
	}
	if !isMarkdown(resolved) {
		return "", notMarkdownRefusal(resolved)
	}
	return resolved, nil
}

func (s *Service) resolveWithinRoot(path string) (string, error) {
	if err := s.validateWorkspaceRoot(); err != nil {
		return "", err
	}
	absolute, err := filepath.Abs(path)
	if err != nil {
		return "", err
	}
	relative, err := filepath.Rel(s.root, absolute)
	if err != nil || relativePathEscapes(relative) {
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
			if errors.Is(err, os.ErrNotExist) {
				return parentMissingRefusal(part)
			}
			return unexaminableRefusal(err, part)
		}
		if info.Mode()&os.ModeSymlink != 0 {
			return errors.New("symbolic links are not supported")
		}
		// A named pipe called pipe.md is a Markdown document by its name and
		// nothing like one underneath, and opening one waits for a writer that
		// may never come. Sockets and devices open the same way. Refused here,
		// with the symbolic links, because this walk is what every operation
		// resolves through - so nothing downstream ever opens one.
		if !info.Mode().IsRegular() && !info.IsDir() {
			return notARealEntryRefusal(part)
		}
		if index < len(parts)-1 && !info.IsDir() {
			return parentMissingRefusal(part)
		}
	}
	return nil
}

func documentFrom(path string, content []byte) Document {
	return Document{Path: path, Name: filepath.Base(path), Content: string(content), Version: versionOf(content)}
}

func versionOf(content []byte) string {
	return fmt.Sprintf("%x", sha256.Sum256(content))
}

// Root is the open folder, by the path it was opened with, or empty.
func (s *Service) Root() string { return s.root }

// IsMarkdownName says whether a file of this name is one MDWN opens.
func IsMarkdownName(path string) bool { return isMarkdown(path) }

func isMarkdown(path string) bool {
	extension := strings.ToLower(filepath.Ext(path))
	return extension == ".md" || extension == ".markdown"
}
