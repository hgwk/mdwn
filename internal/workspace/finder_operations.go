package workspace

import (
	"errors"
	"path/filepath"
)

func (s *Service) SetFinderLabel(path, expectedIdentity string, label int) (EntryMutationResult, error) {
	resolved, inspected, err := s.inspectStableEntry(path)
	if err != nil {
		return EntryMutationResult{}, err
	}
	if !s.expectedIdentityMatches(resolved, expectedIdentity, inspected.identity) {
		return EntryMutationResult{}, unverifiedEntryRefusal(path)
	}
	if label < 0 || label > 7 {
		return EntryMutationResult{}, errors.New("Finder label must be between 0 and 7")
	}
	before, err := s.snapshotBeforeMutation()
	if err != nil {
		return EntryMutationResult{}, err
	}
	if err = setFinderLabelStable(s, resolved, inspected, label); err != nil {
		return EntryMutationResult{}, colorRefusal(err, filepath.Base(resolved))
	}
	return s.finishFinderMutation(before, resolved, &label, s.snapshot), nil
}

func (s *Service) SetFinderIcon(path, imagePath, expectedIdentity string) (EntryMutationResult, error) {
	resolved, inspected, err := s.inspectStableEntry(path)
	if err != nil {
		return EntryMutationResult{}, err
	}
	if !s.expectedIdentityMatches(resolved, expectedIdentity, inspected.identity) {
		return EntryMutationResult{}, unverifiedEntryRefusal(path)
	}
	if !inspected.isDir {
		return EntryMutationResult{}, errors.New("an icon can be set only on a folder")
	}
	before, err := s.snapshotBeforeMutation()
	if err != nil {
		return EntryMutationResult{}, err
	}
	if err = setFinderIconStable(s, resolved, inspected, imagePath); err != nil {
		if errors.Is(err, errMutationApplied) {
			return s.finishFinderMutation(before, resolved, nil,
				func() (Snapshot, error) { return Snapshot{}, err }), nil
		}
		return EntryMutationResult{}, iconRefusal(err, filepath.Base(resolved))
	}
	return s.finishFinderMutation(before, resolved, nil, s.snapshot), nil
}

func (s *Service) ResetFinderIcon(path, expectedIdentity string) (EntryMutationResult, error) {
	resolved, inspected, err := s.inspectStableEntry(path)
	if err != nil {
		return EntryMutationResult{}, err
	}
	if !s.expectedIdentityMatches(resolved, expectedIdentity, inspected.identity) {
		return EntryMutationResult{}, unverifiedEntryRefusal(path)
	}
	if !inspected.isDir {
		return EntryMutationResult{}, errors.New("an icon can be reset only on a folder")
	}
	before, err := s.snapshotBeforeMutation()
	if err != nil {
		return EntryMutationResult{}, err
	}
	if err = resetFinderIconStable(s, resolved, inspected); err != nil {
		if errors.Is(err, errMutationApplied) {
			return s.finishFinderMutation(before, resolved, nil,
				func() (Snapshot, error) { return Snapshot{}, err }), nil
		}
		return EntryMutationResult{}, iconResetRefusal(err, filepath.Base(resolved))
	}
	return s.finishFinderMutation(before, resolved, nil, s.snapshot), nil
}
