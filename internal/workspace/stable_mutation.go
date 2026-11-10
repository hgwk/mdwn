package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"syscall"
)

var errEntryChangedDuringMutation = errors.New("entry changed during filesystem operation")
var errMutationApplied = errors.New("filesystem mutation was applied but could not be verified")

type stableEntry struct {
	resolved  string
	name      string
	parent    *saveDirectory
	inspected inspectedEntry
}

func (entry *stableEntry) Close() error { return entry.parent.Close() }

func (s *Service) verifyExpectedEntry(entry *stableEntry, identity string) error {
	if !s.expectedIdentityMatches(entry.resolved, identity, entry.inspected.identity) {
		return unverifiedEntryRefusal(entry.resolved)
	}
	return nil
}

func (s *Service) openStableEntry(path string) (*stableEntry, error) {
	resolved, err := s.resolveWithinRoot(path)
	if err != nil {
		return nil, err
	}
	if resolved == s.root {
		return nil, errors.New("the workspace root cannot be changed")
	}
	directory, name, err := s.openPathDirectory(resolved)
	if err != nil {
		return nil, err
	}
	inspected, err := inspectEntryIdentity(directory, name)
	if err != nil {
		_ = directory.Close()
		// Rename, move, colour and icon all come through here, so this says what
		// it did rather than naming one of them - and matches the wording the
		// other identity inspections use.
		return nil, inspectionRefusal(err, filepath.Base(resolved))
	}
	if !inspected.isDir && !isMarkdown(resolved) {
		_ = directory.Close()
		return nil, notMarkdownEntryRefusal(path)
	}
	return &stableEntry{resolved: resolved, name: name, parent: directory, inspected: inspected}, nil
}

func (s *Service) inspectStableEntry(path string) (string, inspectedEntry, error) {
	entry, err := s.openStableEntry(path)
	if err != nil {
		return "", inspectedEntry{}, err
	}
	defer entry.Close()
	return entry.resolved, entry.inspected, nil
}

func (s *Service) renameResolvedStable(
	source, destination string,
	expected inspectedEntry,
) (RenameResult, error) {
	entry, err := s.openStableEntry(source)
	if err != nil {
		return RenameResult{}, err
	}
	defer entry.Close()
	if !sameInspectedEntry(expected, entry.inspected) {
		return RenameResult{}, fmt.Errorf("%q changed before it could be moved", entry.name)
	}
	targetDirectory, targetName, err := s.openPathDirectory(destination)
	if err != nil {
		return RenameResult{}, err
	}
	defer targetDirectory.Close()
	return s.renameStableEntry(entry, targetDirectory, targetName, destination)
}

func (s *Service) renameStableEntry(
	entry *stableEntry, targetDirectory *saveDirectory, targetName, destination string,
) (RenameResult, error) {
	// Renaming and moving are one operation to the filesystem and two things to
	// ask for, and the reader is looking at whichever dialog they opened while
	// they read the answer. The folder changing is the difference.
	refuse := renameRefusal
	if filepath.Dir(entry.resolved) != filepath.Dir(destination) {
		refuse = moveRefusal
	}
	if entry.resolved == destination {
		snapshot, err := s.snapshot()
		return RenameResult{
			Workspace: snapshot, OldPath: entry.resolved, NewPath: destination,
			IsDir: entry.inspected.isDir, Applied: true,
		}, err
	}
	if err := entry.parent.ensureStable(); err != nil {
		return RenameResult{}, fmt.Errorf("%q changed before it could be moved", entry.name)
	}
	if err := targetDirectory.ensureStable(); err != nil {
		return RenameResult{}, fmt.Errorf("%q target folder changed before the move", entry.name)
	}
	current, err := inspectEntryIdentity(entry.parent, entry.name)
	if err != nil {
		return RenameResult{}, refuse(err, entry.name)
	}
	if !sameInspectedEntry(entry.inspected, current) {
		return RenameResult{}, fmt.Errorf("%q changed before it could be moved", entry.name)
	}
	caseOnly := false
	if caseOnlyNames(entry.name, targetName) {
		sourceParent, sourceErr := inspectOpenFile(entry.parent.file, true)
		targetParent, targetErr := inspectOpenFile(targetDirectory.file, true)
		targetEntry, entryErr := inspectEntryIdentity(targetDirectory, targetName)
		targetExact, exactErr := directoryContainsExactName(targetDirectory, targetName)
		caseOnly = sourceErr == nil && targetErr == nil && entryErr == nil &&
			exactErr == nil && !targetExact && sameInspectedEntry(sourceParent, targetParent) &&
			sameInspectedEntry(entry.inspected, targetEntry)
	}
	before, err := s.snapshotBeforeMutation()
	if err != nil {
		return RenameResult{}, err
	}
	if err = renameEntryAt(
		entry.parent, entry.name, targetDirectory, targetName, entry.inspected, caseOnly,
	); err != nil {
		switch {
		case errors.Is(err, errMutationApplied):
			result := s.finishRenamedEntry(before, entry.resolved, destination, entry.inspected.isDir,
				func() (Snapshot, error) { return Snapshot{}, err })
			return result, nil
		case errors.Is(err, errEntryChangedDuringMutation):
			return RenameResult{}, fmt.Errorf("%q changed while it was being moved", entry.name)
		case errors.Is(err, os.ErrExist):
			// The only branch here that used to name nothing, while creating onto
			// a taken name has always answered with the name. Moving lands here
			// too, and a reader who dropped a file on a folder was told something
			// was in the way without being told what.
			return RenameResult{}, fmt.Errorf("%q already exists", shortName(targetName))
		case errors.Is(err, os.ErrNotExist):
			return RenameResult{}, refuse(err, entry.name)
		case errors.Is(err, syscall.ENAMETOOLONG):
			// Same reasoning as the taken name above: the volume turned down the
			// name that was asked for, so that is the name to answer with. The
			// document being renamed is not what is wrong.
			return RenameResult{}, refuse(err, targetName)
		default:
			return RenameResult{}, refuse(err, entry.name)
		}
	}
	if err = targetDirectory.ensureStable(); err != nil {
		result := s.finishRenamedEntry(before, entry.resolved, destination, entry.inspected.isDir,
			func() (Snapshot, error) {
				return Snapshot{}, fmt.Errorf("%q was moved, but its target folder changed", entry.name)
			})
		return result, nil
	}
	if err = entry.parent.ensureStable(); err != nil {
		result := s.finishRenamedEntry(before, entry.resolved, destination, entry.inspected.isDir,
			func() (Snapshot, error) {
				return Snapshot{}, fmt.Errorf("%q was moved, but its source folder changed", entry.name)
			})
		return result, nil
	}
	moved, err := inspectEntryIdentity(targetDirectory, targetName)
	if err != nil || !sameInspectedEntry(entry.inspected, moved) {
		// The rename already happened. Reporting it as refused left the frontend
		// on the old path, where recovery could recreate the document.
		result := s.finishRenamedEntry(before, entry.resolved, destination, entry.inspected.isDir,
			func() (Snapshot, error) {
				return Snapshot{}, fmt.Errorf("%q was moved, but it changed during the move", entry.name)
			})
		return result, nil
	}
	return s.finishRenamedEntry(
		before, entry.resolved, destination, entry.inspected.isDir, s.snapshot,
	), nil
}

func reconcileRenameFailure(
	sourceDirectory *saveDirectory, source string,
	targetDirectory *saveDirectory, target string,
	expected inspectedEntry, cause error,
) error {
	sourceAfter, sourceErr := inspectEntryIdentity(sourceDirectory, source)
	if sourceErr == nil && sameInspectedEntry(expected, sourceAfter) {
		return cause
	}
	targetAfter, targetErr := inspectEntryIdentity(targetDirectory, target)
	if errors.Is(sourceErr, os.ErrNotExist) && targetErr == nil && sameInspectedEntry(expected, targetAfter) {
		return nil
	}
	return errors.Join(cause, sourceErr, targetErr, errEntryChangedDuringMutation)
}
