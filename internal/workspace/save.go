package workspace

import (
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"syscall"
	"time"
)

type saveSource struct {
	file        *os.File
	info        os.FileInfo
	content     []byte
	metadataKey string
	readOnly    bool
	identity    string
}

// How long a save waits for another program to let go of the file. Long enough
// for a neighbouring editor's own save to finish, short enough that the
// interface does not appear to hang.
const lockWait = time.Second

func (s *Service) Save(path, content, expectedVersion, expectedIdentity string) (document Document, err error) {
	// Installed before the first thing that can fail, not after it. Resolving
	// the path walks the folders above the document, and a folder it cannot
	// reach is reported by the shared walk in the wording of a create - so
	// saving into a workspace that had lost its permissions said "note.md"
	// cannot be created here, about a document that already exists and was
	// being saved. Everything Save can return now goes through the one place
	// that puts Save's own voice on it. The path stands in for the resolved
	// name until there is one, so the document is still named.
	resolved := path
	defer func() {
		if err != nil {
			err = sanitizedSaveError(err, resolved)
		}
	}()
	// Into its own variable first: resolveMarkdown returns an empty string when
	// it fails, and assigning that straight to resolved left the deferred
	// wording with no name to use - it said "." cannot be written here.
	walked, err := s.resolveMarkdown(path)
	if err != nil {
		return Document{}, err
	}
	resolved = walked
	directory, base, err := s.openPathDirectory(resolved)
	if err != nil {
		return Document{}, err
	}
	defer directory.Close()
	source, err := openSaveSource(directory, base)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return Document{}, err
	}
	if source != nil {
		defer source.file.Close()
		// An empty expected version is the compare-and-create operation used to
		// restore a deleted document. Never let it replace a file recreated at
		// the same path between the missing check and this call.
		if expectedVersion == "" {
			return Document{}, ErrRecreated
		}
		if err = s.preflightSaveIdentity(resolved, expectedIdentity, source); err != nil {
			return Document{}, err
		}
		if err = lockForSave(source.file); err != nil {
			return Document{}, err
		}
		defer unlockForSave(source.file)
		if expectedVersion != "" && versionOf(source.content) != expectedVersion {
			return Document{}, ErrConflict
		}
		if source.readOnly {
			return Document{}, ErrReadOnly
		}
	} else {
		if expectedVersion != "" || expectedIdentity != "" {
			return Document{}, ErrMissing
		}
	}
	candidate, candidateName, err := writeSaveCandidate(directory, content, source)
	if err != nil {
		return Document{}, err
	}
	defer func() {
		if mayRemoveSaveCandidate(err) {
			_ = directory.remove(candidateName)
		}
	}()
	candidateInfo, err := candidate.Stat()
	if err != nil {
		return Document{}, err
	}
	if err = candidate.Close(); err != nil {
		return Document{}, err
	}
	if source == nil {
		err = commitNewSave(directory, candidateName, base, candidateInfo)
	} else {
		err = commitExistingSave(directory, candidateName, base, candidateInfo, func(displaced string) error {
			return validateDisplacedSource(directory, displaced, source)
		})
	}
	if err != nil {
		return Document{}, err
	}
	// The swap is done and the bytes were synced; a failed directory sync only
	// doubts the rename across a crash. Failing the save here made every later one conflict.
	_ = directory.sync()
	if s.afterSaveCommit != nil {
		s.afterSaveCommit()
	}
	updated, err := validateCommittedSave(directory, base, candidateInfo, content)
	if err != nil {
		return Document{}, err
	}
	previousIdentity := ""
	if source != nil {
		previousIdentity = source.identity
	}
	s.recordIdentityChange(resolved, previousIdentity, updated.identity)
	document = documentFrom(resolved, []byte(content))
	document.Identity = updated.identity
	return document, nil
}

func (s *Service) preflightSaveIdentity(
	resolved, expectedIdentity string, source *saveSource,
) error {
	if source.identity == "" && source.readOnly {
		return ErrReadOnly
	}
	if !s.expectedIdentityMatches(resolved, expectedIdentity, source.identity) {
		return ErrConflict
	}
	return nil
}

func validateCommittedSave(
	directory *saveDirectory, name string, candidateInfo os.FileInfo, expectedContent string,
) (inspectedEntry, error) {
	current, err := openSaveSource(directory, name)
	if err != nil {
		return inspectedEntry{}, ErrConflict
	}
	defer current.file.Close()
	if !os.SameFile(candidateInfo, current.info) || string(current.content) != expectedContent ||
		current.identity == "" {
		return inspectedEntry{}, ErrConflict
	}
	// Another same-authority process can still replace the path after this exact
	// candidate/content check and before the result crosses the bridge. The next
	// identity-checked save or mutation will reject it.
	return inspectedEntry{identity: current.identity}, nil
}

func openSaveSource(directory *saveDirectory, name string) (*saveSource, error) {
	file, err := directory.openFile(name, false)
	if err != nil {
		return nil, err
	}
	info, err := file.Stat()
	if err != nil {
		file.Close()
		return nil, err
	}
	content, err := io.ReadAll(file)
	if err != nil {
		file.Close()
		return nil, err
	}
	metadataKey, err := saveMetadataFingerprint(file)
	if err != nil {
		file.Close()
		return nil, err
	}
	inspected, identityErr := inspectOpenFile(file, false)
	if identityErr != nil {
		inspected = inspectedEntry{}
	}
	return &saveSource{
		file: file, info: info, content: content, metadataKey: metadataKey,
		readOnly: documentIsReadOnly(directory, name, file, info), identity: inspected.identity,
	}, nil
}

func writeSaveCandidate(directory *saveDirectory, content string, source *saveSource) (*os.File, string, error) {
	file, name, err := directory.createCandidate(source != nil)
	if err != nil {
		if errors.Is(err, errMutationApplied) && name != "" {
			_ = directory.remove(name)
		}
		return nil, "", err
	}
	ok := false
	defer func() {
		if !ok {
			file.Close()
			_ = directory.remove(name)
		}
	}()
	if _, err = file.WriteString(content); err != nil {
		return nil, "", err
	}
	if source != nil {
		if err = file.Chmod(source.info.Mode()); err != nil {
			return nil, "", err
		}
		if err = copySaveMetadata(source.file, file); err != nil {
			return nil, "", err
		}
	}
	if err = file.Sync(); err != nil {
		return nil, "", err
	}
	ok = true
	return file, name, nil
}

func validateDisplacedSource(directory *saveDirectory, name string, source *saveSource) error {
	current, err := openSaveSource(directory, name)
	if errors.Is(err, os.ErrNotExist) {
		return ErrMissing
	}
	if err != nil {
		return err
	}
	defer current.file.Close()
	if current.readOnly {
		return ErrReadOnly
	}
	if !os.SameFile(source.info, current.info) || versionOf(source.content) != versionOf(current.content) {
		return ErrConflict
	}
	if source.info.Mode() != current.info.Mode() || source.metadataKey != current.metadataKey {
		return ErrConflict
	}
	return nil
}

func sanitizedSaveError(err error, resolved string) error {
	// MDWN's absolute paths stay private, but the document has to be named: the
	// banner can be showing a failure that belongs to a document other than the
	// one on screen.
	// Not shortened, unlike entryRefusal: the frontend parses this message and
	// compares the quoted name against the document's own base name to decide
	// which recovery to offer (lib/document-save-issue.ts sameDocumentName). An
	// ellipsis here made every name over 48 characters fall through to a generic
	// failure, losing both the specific wording and the retry affordance.
	// Shortening for display belongs in the banner, which does it.
	name := filepath.Base(resolved)
	if errors.Is(err, errSaveRollback) {
		return fmt.Errorf("%q could not be restored after a failed save; recovery files were preserved in the same folder: %w",
			name, errSaveRollback)
	}
	// Location failures are already basename-only and typed. Preserve them so
	// the caller can distinguish a missing parent, an unavailable workspace and
	// a different directory that appeared at the workspace path.
	for _, location := range []error{
		ErrParentMissing, ErrWorkspaceMissing, ErrWorkspaceUnavailable, ErrWorkspaceReplaced,
	} {
		if errors.Is(err, location) {
			return err
		}
	}
	for _, sentinel := range []error{ErrRecreated, ErrConflict, ErrMissing, ErrReadOnly, ErrLocked} {
		if errors.Is(err, sentinel) {
			return fmt.Errorf("%q %w", name, sentinel)
		}
	}
	// The cause, when there is one worth saying. A full disk used to arrive here
	// as "cannot be written here", which sounds like permissions and leaves the
	// reader nothing to act on - while Duplicate, on the same syscall, has always
	// said "no space left on device". Only a filesystem error is unwrapped:
	// bareCause reduces those to a bare errno, so the candidate's path is gone
	// with the rest of it. Anything else keeps the plain phrase, because an
	// ordinary error carries its path in its text and there is nothing to strip.
	// A volume that cannot exchange two files says so as a bare ENOTSUP, which
	// reads as a passing fault worth retrying and is neither: no save will ever
	// succeed there. Measured on an HFS+ image - reading worked and every save
	// came back "operation not supported".
	if errors.Is(err, ErrVolumeCannotReplace) {
		return fmt.Errorf("%q cannot be replaced on this disk: %w", name, ErrVolumeCannotReplace)
	}
	if cause := filesystemCause(err); cause != nil {
		return fmt.Errorf("%q cannot be written here: %w", name, cause)
	}
	return fmt.Errorf("%q cannot be written here", name)
}

// The errno, when the failure came from the filesystem. A syscall.Errno says
// what happened and names nothing, which is exactly what may be repeated to the
// reader; the wrappers around one carry the candidate's path, so they are
// unwrapped rather than printed. Anything else is not a cause worth repeating -
// it has no errno to reduce to and may carry a path in its text.
//
// The bare form matters as much as the wrapped ones: the rename the commit uses
// is APFS-only, and an HFS+ volume refuses it with a plain ENOTSUP.
func filesystemCause(err error) error {
	var linkError *os.LinkError
	if errors.As(err, &linkError) {
		return linkError.Err
	}
	var pathError *os.PathError
	if errors.As(err, &pathError) {
		return pathError.Err
	}
	var errno syscall.Errno
	if errors.As(err, &errno) {
		return errno
	}
	return nil
}
