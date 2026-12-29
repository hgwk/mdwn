package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

func (s *Service) Trash(path, expectedIdentity string) (TrashResult, error) {
	resolved, _, err := s.entry(path)
	if err != nil {
		return TrashResult{}, err
	}
	name := filepath.Base(resolved)
	if strings.TrimSpace(expectedIdentity) == "" {
		return TrashResult{}, fmt.Errorf("%q was not verified; nothing was moved to Trash", name)
	}
	inspected, err := s.inspectResolvedEntry(resolved)
	if err != nil {
		return TrashResult{}, inspectionRefusal(err, name)
	}
	if !s.expectedIdentityMatches(resolved, expectedIdentity, inspected.identity) {
		return TrashResult{}, fmt.Errorf("%q changed while Trash confirmation was open; nothing was moved", name)
	}
	if err = s.validateWorkspaceRoot(); err != nil {
		return TrashResult{}, err
	}
	before, err := s.snapshotBeforeMutation()
	if err != nil {
		return TrashResult{}, err
	}
	if err = s.validateWorkspaceRoot(); err != nil {
		return TrashResult{}, err
	}
	current, err := s.inspectResolvedEntry(resolved)
	if err != nil {
		return TrashResult{}, inspectionRefusal(err, name)
	}
	if !s.expectedIdentityMatches(resolved, expectedIdentity, current.identity) {
		return TrashResult{}, fmt.Errorf("%q changed before it could be moved to Trash; nothing was moved", name)
	}
	// Native Trash APIs accept a path rather than the verified handle. A process
	// with the same filesystem authority can still replace that final path in the
	// very small interval between this comparison and the platform call.
	if s.trashRoot != "" {
		err = moveToConfiguredTrash(resolved, s.trashRoot)
	} else {
		err = moveToSystemTrash(resolved)
	}
	if err != nil {
		return TrashResult{}, shortenNameInside(err, name)
	}
	return s.finishTrashedEntry(before, resolved, inspected.isDir, s.snapshot), nil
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
