package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// A refusal names the item so the reader knows which one it is about, but the
// name comes from them and has no length. A 300 character name produced a 350
// character message, and driven through the dialog in the running app that
// unbreakable run pushed the message and the text field past the right edge of
// the window. The reason is the useful part; the name only has to be
// recognisable.
const refusalNameLimit = 48

func shortName(name string) string {
	runes := []rune(name)
	if len(runes) <= refusalNameLimit {
		return name
	}
	return string(runes[:refusalNameLimit]) + "…"
}

// entryRefusal keeps MDWN's absolute paths out of anything the reader sees and
// names the item that could not be changed. Permission denied is the one cause
// whose wording depends on what was asked for, so each caller says which it was:
// one wording served all of them, and it was the wording for creating. Measured
// in the running app, clicking an unreadable document to open it answered
// "cannot be created here", and so did the Rename dialog about a rename.
func entryRefusal(err error, rawName string) error {
	return refusal(err, rawName, missingFromWorkspace, "cannot be created here")
}

// openRefusal is for reading a document this workspace listed. Gone, it reports
// the wording the frontend classifies on to raise the recovery banner, so this
// phrase is part of the contract with document-save-issue.ts.
const missingFromWorkspace = "is no longer in this workspace"

func openRefusal(err error, rawName string) error {
	return refusal(err, rawName, missingFromWorkspace, "cannot be read")
}

// externalFileRefusal is for a path handed over from outside - Finder, or a
// launch argument. A file that is not there cannot be said to have left this
// workspace: it may never have been in it, and at the point the path fails to
// resolve there is no way to know. Measured in the app, double-clicking a deleted
// file in another folder answered "is no longer in this workspace" while a
// different workspace was open.
func externalFileRefusal(err error, rawName string) error {
	return refusal(err, rawName, "could not be found", "cannot be read")
}

// renameRefusal and moveRefusal are for changing where an entry is, where it is
// a folder that refuses rather than the entry itself. Which of the two the reader
// asked for is the difference between the name changing and the folder changing,
// and it is the dialog they are looking at while they read the answer.
func renameRefusal(err error, rawName string) error {
	return refusal(err, rawName, missingFromWorkspace, "cannot be renamed here")
}

func moveRefusal(err error, rawName string) error {
	return refusal(err, rawName, missingFromWorkspace, "cannot be moved here")
}

func refusal(err error, rawName, missing, denied string) error {
	name := shortName(rawName)
	switch {
	case err == nil:
		return nil
	case errors.Is(err, os.ErrExist):
		return fmt.Errorf("%q already exists", name)
	case errors.Is(err, os.ErrNotExist):
		return fmt.Errorf("%q %s", name, missing)
	case errors.Is(err, os.ErrPermission):
		return fmt.Errorf("%q %s", name, denied)
	}
	return fmt.Errorf("%q could not be used: %w", name, bareCause(err))
}

// bareCause drops the paths a filesystem error prints and keeps the part that
// says what went wrong. os.PathError carries one absolute path and os.LinkError
// carries two, and neither may reach the reader.
func bareCause(err error) error {
	var linkError *os.LinkError
	if errors.As(err, &linkError) {
		return linkError.Err
	}
	var pathError *os.PathError
	if errors.As(err, &pathError) {
		return pathError.Err
	}
	return err
}

func (s *Service) Rename(path, requestedName, expectedIdentity string) (RenameResult, error) {
	entry, err := s.openStableEntry(path)
	if err != nil {
		return RenameResult{}, err
	}
	defer entry.Close()
	if err = s.verifyExpectedEntry(entry, expectedIdentity); err != nil {
		return RenameResult{}, err
	}
	name, err := validName(requestedName)
	if err != nil {
		return RenameResult{}, err
	}
	if !entry.inspected.isDir {
		if filepath.Ext(name) == "" {
			name += filepath.Ext(entry.resolved)
		}
		if !isMarkdown(name) {
			return RenameResult{}, errors.New("markdown files must use .md or .markdown")
		}
	}
	return s.renameStableEntry(entry, entry.parent, name, filepath.Join(filepath.Dir(entry.resolved), name))
}

func (s *Service) CreateFolder(parent, requestedName string) (CreateFolderResult, error) {
	// The current UI creates only at the verified workspace root. A future
	// nested-folder create surface must carry the parent Entry identity.
	directory, err := s.resolveWithinRoot(parent)
	if err != nil {
		return CreateFolderResult{}, err
	}
	name, err := validName(requestedName)
	if err != nil {
		return CreateFolderResult{}, err
	}
	opened, err := s.openWorkspaceDirectory(directory)
	if err != nil {
		return CreateFolderResult{}, err
	}
	defer opened.Close()
	if err = opened.ensureStable(); err != nil {
		return CreateFolderResult{}, entryRefusal(err, name)
	}
	before, err := s.snapshotBeforeMutation()
	if err != nil {
		return CreateFolderResult{}, err
	}
	if err = opened.ensureStable(); err != nil {
		return CreateFolderResult{}, entryRefusal(err, name)
	}
	created, err := createDirectoryAt(opened, name, 0o755)
	if err != nil {
		if errors.Is(err, errMutationApplied) {
			return s.finishCreatedFolder(before, directory, filepath.Join(directory, name), name,
				func() (Snapshot, error) { return Snapshot{}, err }, created.identity), nil
		}
		return CreateFolderResult{}, entryRefusal(err, name)
	}
	if err = opened.ensureStable(); err != nil {
		result := s.finishCreatedFolder(before, directory, filepath.Join(directory, name), name,
			func() (Snapshot, error) { return Snapshot{}, err }, created.identity)
		return result, nil
	}
	return s.finishCreatedFolder(
		before, directory, filepath.Join(directory, name), name, s.snapshot, created.identity,
	), nil
}

func (s *Service) Move(
	path, targetFolder, expectedIdentity, expectedTargetIdentity string,
) (RenameResult, error) {
	entry, err := s.openStableEntry(path)
	if err != nil {
		return RenameResult{}, err
	}
	defer entry.Close()
	if err = s.verifyExpectedEntry(entry, expectedIdentity); err != nil {
		return RenameResult{}, err
	}
	target, err := s.resolveWithinRoot(targetFolder)
	if err != nil {
		return RenameResult{}, err
	}
	targetDirectory, err := s.openWorkspaceDirectory(target)
	if err != nil {
		return RenameResult{}, err
	}
	defer targetDirectory.Close()
	targetInspected, err := inspectOpenFile(targetDirectory.file, true)
	if err != nil || !s.expectedIdentityMatches(target, expectedTargetIdentity, targetInspected.identity) {
		return RenameResult{}, unverifiedEntryRefusal(targetFolder)
	}
	if entry.inspected.isDir {
		relative, relErr := filepath.Rel(entry.resolved, target)
		if relErr == nil && relative != ".." && !strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
			return RenameResult{}, errors.New("a folder cannot be moved into itself")
		}
	}
	destination := filepath.Join(target, filepath.Base(entry.resolved))
	return s.renameStableEntry(entry, targetDirectory, filepath.Base(destination), destination)
}

func (s *Service) InspectEntry(path, expectedIdentity string) (string, error) {
	resolved, _, err := s.entry(path)
	if err != nil {
		return "", err
	}
	inspected, err := s.inspectResolvedEntry(resolved)
	if err != nil {
		return "", inspectionRefusal(err, filepath.Base(resolved))
	}
	if !s.expectedIdentityMatches(resolved, expectedIdentity, inspected.identity) {
		return "", unverifiedEntryRefusal(resolved)
	}
	return inspected.identity, nil
}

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
		return TrashResult{}, err
	}
	return s.finishTrashedEntry(before, resolved, inspected.isDir, s.snapshot), nil
}

func (s *Service) inspectResolvedEntry(resolved string) (inspectedEntry, error) {
	directory, name, err := s.openPathDirectory(resolved)
	if err != nil {
		return inspectedEntry{}, err
	}
	defer directory.Close()
	return inspectEntryIdentity(directory, name)
}

func inspectionRefusal(err error, name string) error {
	if errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("%q is no longer in this workspace", name)
	}
	if errors.Is(err, os.ErrPermission) {
		return fmt.Errorf("%q could not be verified with the current permissions", name)
	}
	return fmt.Errorf("%q could not be verified", name)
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

func (s *Service) entry(path string) (string, os.FileInfo, error) {
	resolved, err := s.resolveWithinRoot(path)
	if err != nil {
		return "", nil, err
	}
	if resolved == s.root {
		return "", nil, errors.New("the workspace root cannot be changed")
	}
	info, err := os.Stat(resolved)
	if err != nil {
		return "", nil, entryRefusal(err, filepath.Base(resolved))
	}
	if err = s.validateWorkspaceRoot(); err != nil {
		return "", nil, err
	}
	if !info.IsDir() && !isMarkdown(resolved) {
		return "", nil, errors.New("only markdown files and folders are supported")
	}
	return resolved, info, nil
}

func validName(requested string) (string, error) {
	name := strings.TrimSpace(requested)
	if name == "" || name == "." || name == ".." || strings.HasPrefix(name, ".") || filepath.Base(name) != name {
		return "", errors.New("name must be one visible file or folder name")
	}
	return name, nil
}
