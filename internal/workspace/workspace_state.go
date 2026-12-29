package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

// ErrWorkspaceMissing is reserved for a path that is known not to be a
// workspace, such as an existing regular file. ENOENT cannot use this label:
// an unplugged volume and a deleted folder are indistinguishable at this layer.
var ErrWorkspaceMissing = errors.New("workspace folder is missing")

// ErrWorkspaceUnavailable keeps a remembered workspace when its path cannot be
// reached. The original folder may return after a volume mounts or a share wakes.
var ErrWorkspaceUnavailable = errors.New("workspace folder is unavailable")

// ErrWorkspaceReplaced means the selected path now names a different directory
// identity. Operations must stop until the reader explicitly opens it.
var ErrWorkspaceReplaced = errors.New("workspace folder was replaced")

// ErrParentMissing is specific to a document's containing folder. It remains
// typed through save sanitisation so the UI can offer the right recovery.
var ErrParentMissing = errors.New("parent folder is missing from the workspace")

var ErrOutsideWorkspace = errors.New("is outside the active workspace")

// ErrVolumeCannotReplace is the volume refusing to exchange two files, which is
// how an existing document is replaced. HFS+ answers the exchange with a plain
// ENOTSUP, so the disk is telling us it can never do this - not that something
// went wrong this time. Only the exchanging platforms raise it, but the save
// refusal every platform shares names it, so it is declared for all of them.
//
// Replaced, not saved: measured on an HFS+ image, creating a document there
// works and writing over it does not, because a new one takes the exclusive
// create and only an existing one takes the exchange. Saying "cannot be saved"
// would be wrong about the first and would repeat the banner above it, which
// already says the save failed.
var ErrVolumeCannotReplace = errors.New(
	"its format cannot exchange one file for another, which is how MDWN saves over a document. " +
		"Copy the folder to another disk to edit it there",
)
var ErrOpenedFileChanged = errors.New("changed before the file could be opened")
var ErrOpenedWorkspaceChanged = errors.New("workspace changed before it could be opened")

// ErrEntryUnverified is the shared refusal for nine operations: what is on disk
// at that path is not what the tree listed. Driven in the running app, replacing
// a document and then trashing it correctly left the stranger's file alone - but
// said "entry was not verified", which names neither what happened nor the way
// out. Reopening the document does not clear it, because the tree keeps the old
// identity; reopening the folder does, which was measured there too.
var ErrEntryUnverified = errors.New("is not what MDWN listed here")

var errWorkspaceRootChanged = errors.New("workspace root identity changed")

func (s *Service) validateWorkspaceRoot() error {
	if s.root == "" || s.rootReal == "" || s.rootInfo == nil {
		return errors.New("no workspace is open")
	}
	return validateRootIdentity(s.root, s.rootReal, s.rootInfo)
}

func validateRootIdentity(root, expectedReal string, expected os.FileInfo) error {
	currentReal, err := filepath.EvalSymlinks(root)
	if err != nil {
		return workspaceRefusal(err, root)
	}
	if !sameResolvedRoot(currentReal, expectedReal) {
		return workspaceReplacedRefusal(root)
	}
	current, err := os.Stat(currentReal)
	if err != nil {
		return workspaceRefusal(err, root)
	}
	if !current.IsDir() || !os.SameFile(expected, current) {
		return workspaceReplacedRefusal(root)
	}
	return nil
}

func sameResolvedRoot(left, right string) bool {
	left = filepath.Clean(left)
	right = filepath.Clean(right)
	if runtime.GOOS == "windows" {
		return strings.EqualFold(left, right)
	}
	return left == right
}

func (s *Service) snapshot() (Snapshot, error) {
	if err := s.validateWorkspaceRoot(); err != nil {
		return Snapshot{}, err
	}
	directory, err := openStableDirectoryAtIdentity(s.rootReal, ".", s.rootInfo)
	if err != nil {
		if rootErr := s.validateWorkspaceRoot(); rootErr != nil {
			return Snapshot{}, rootErr
		}
		return Snapshot{}, workspaceRefusal(err, s.root)
	}
	defer directory.Close()
	tree, skippedLinks, unreadableFolders, skippedEntries, scanErr := scanStableWorkspace(
		s.root, s.rootReal, s.rootInfo, s.rootIdentity, directory,
	)
	if err := s.validateWorkspaceRoot(); err != nil {
		return Snapshot{}, err
	}
	if scanErr != nil {
		return Snapshot{}, workspaceScanRefusal(scanErr, s.root)
	}
	s.noteOutsideChanges(tree)
	snapshot := Snapshot{
		Name: filepath.Base(s.root), Path: s.root, Tree: tree,
		Identity: s.rootIdentity, SkippedLinks: skippedLinks, UnreadableFolders: unreadableFolders,
		SkippedEntries: skippedEntries,
	}
	s.rememberSnapshot(snapshot)
	return snapshot, nil
}

// Refresh rescans the explicitly opened workspace without adopting a different
// directory that later appeared at the same path.
func (s *Service) Refresh() (Snapshot, error) { return s.snapshot() }

func (s *Service) snapshotBeforeMutation() (Snapshot, error) {
	if err := s.validateWorkspaceRoot(); err != nil {
		return Snapshot{}, err
	}
	if s.lastSnapshot.Path == s.root {
		return s.lastSnapshot, nil
	}
	return s.snapshot()
}

func (s *Service) rememberSnapshot(snapshot Snapshot) {
	s.rememberSnapshotIdentities(snapshot)
	s.lastSnapshot = cloneSnapshot(snapshot)
}

func parentMissingRefusal(name string) error {
	return fmt.Errorf("%q %w", name, ErrParentMissing)
}

func workspaceReplacedRefusal(root string) error {
	return fmt.Errorf("%w: %q", ErrWorkspaceReplaced, workspaceName(root))
}

func workspaceRefusal(err error, root string) error {
	name := workspaceName(root)
	if errors.Is(err, os.ErrPermission) {
		return fmt.Errorf("%w: %q: %w", ErrWorkspaceUnavailable, name, os.ErrPermission)
	}
	// Missing, unmounted and transient filesystem failures are deliberately one
	// unavailable state. Claiming deletion here would make callers forget a
	// workspace whose drive merely has not mounted yet.
	return fmt.Errorf("%w: %q", ErrWorkspaceUnavailable, name)
}

func workspaceScanRefusal(err error, root string) error {
	if errors.Is(err, errScanChanged) {
		return err
	}
	return workspaceRefusal(err, root)
}

func workspaceName(root string) string {
	name := filepath.Base(filepath.Clean(root))
	if name == "." || name == string(filepath.Separator) || name == filepath.VolumeName(root) {
		return "selected folder"
	}
	return name
}

func outsideWorkspaceRefusal(path string) error {
	return fmt.Errorf("%q %w", filepath.Base(path), ErrOutsideWorkspace)
}

func openedFileChangedRefusal(path string) error {
	return fmt.Errorf("%q %w", filepath.Base(path), ErrOpenedFileChanged)
}

func openedWorkspaceChangedRefusal(path string) error {
	return fmt.Errorf("%w: %q", ErrOpenedWorkspaceChanged, workspaceName(path))
}

func unverifiedEntryRefusal(path string) error {
	return fmt.Errorf("%q %w, so nothing was changed. Open the folder again to refresh the list.", filepath.Base(path), ErrEntryUnverified)
}
