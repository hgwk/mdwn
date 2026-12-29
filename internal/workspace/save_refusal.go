package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"syscall"
)

// openElsewhere is ErrLocked with the program, when it has a name.
func openElsewhere(program string) error {
	if program == "" {
		return ErrLocked
	}
	return fmt.Errorf("%w: %q", ErrLocked, program)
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
	if errors.Is(err, ErrLocked) {
		return fmt.Errorf("%q %w", name, err)
	}
	for _, sentinel := range []error{ErrRecreated, ErrConflict, ErrMissing, ErrReadOnly} {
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
