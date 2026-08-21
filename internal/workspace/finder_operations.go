package workspace

import (
	"errors"
	"path/filepath"
	"strings"
	"unicode/utf8"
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

// SetFolderEmojiIcon draws the emoji into the folder's custom icon. The reader
// picks a character rather than hunting for an image file, and what lands on the
// folder is an ordinary custom icon that Finder shows like any other.
func (s *Service) SetFolderEmojiIcon(path, emoji, expectedIdentity string) (EntryMutationResult, error) {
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
	emoji = strings.TrimSpace(emoji)
	if emoji == "" {
		return EntryMutationResult{}, errors.New("choose a character for the icon")
	}
	// One visible emoji may contain several runes (flags, skin tones and ZWJ
	// families), but an unbounded string is not an icon and can make AppKit spend
	// arbitrary work measuring text received over the binding.
	if utf8.RuneCountInString(emoji) > 16 {
		return EntryMutationResult{}, errors.New("choose one character for the icon")
	}
	before, err := s.snapshotBeforeMutation()
	if err != nil {
		return EntryMutationResult{}, err
	}
	if err = setFolderEmojiIconStable(s, resolved, inspected, emoji); err != nil {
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
