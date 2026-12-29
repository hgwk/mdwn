package workspace

import (
	"errors"
	"os"
	"time"
)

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
	s.saved = nil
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
		// Last, so a program has the least time to open it in between.
		if program, open := openForWriting(source.info); open {
			return Document{}, openElsewhere(program)
		}
		candidateName, err = nameForExchange(directory, candidateName, exchangeSaveName(string(source.content), content, time.Now()))
		if err != nil {
			return Document{}, err
		}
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
	s.knowOwnStamp(resolved, directory, candidateInfo)
	s.saved = candidateInfo
	if source != nil && s.replaced != nil {
		s.replaced(resolved, source.content, source.info.ModTime(), []byte(content))
	}
	document = documentFrom(resolved, []byte(content))
	document.Identity = updated.identity
	return document, nil
}

// LastSaved is the time and size of the file the last Save left, or a zero time
// when it left none. They are of what was written and not of what is there now,
// which another program may have changed since.
func (s *Service) LastSaved() (time.Time, int64) {
	if s.saved == nil {
		return time.Time{}, 0
	}
	return s.saved.ModTime(), s.saved.Size()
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
