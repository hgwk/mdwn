package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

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
		// Only a Markdown suffix counts as an extension, exactly as in Create:
		// "Release v1.2" is a name with a dot in it, not a file type. Keep the
		// document's own suffix so a .markdown file does not become .md.
		if !isMarkdown(name) {
			name += filepath.Ext(entry.resolved)
		}
		// Unreachable while every renameable entry is itself Markdown; kept so a
		// future entry source cannot quietly write a non-Markdown document name.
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
			// Two different mistakes, and the reader made one of them. Dropping a
			// folder on a subfolder of itself is by far the likelier, and saying
			// "into itself" for it describes something they did not do. Both name
			// their ends, like every other refusal here.
			name := filepath.Base(entry.resolved)
			if relative == "." {
				return RenameResult{}, fmt.Errorf("%q cannot be moved into itself", name)
			}
			return RenameResult{}, fmt.Errorf(
				"%q cannot be moved into %q, which is inside it", name, filepath.Base(target),
			)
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
		return TrashResult{}, shortenNameInside(err, name)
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
		// Trash and the identity check share this, and neither creates anything.
		return "", nil, unexaminableRefusal(err, filepath.Base(resolved))
	}
	if err = s.validateWorkspaceRoot(); err != nil {
		return "", nil, err
	}
	if !info.IsDir() && !isMarkdown(resolved) {
		return "", nil, notMarkdownEntryRefusal(path)
	}
	return resolved, info, nil
}

// One sentence used to cover all of these, and a reader could not tell which
// rule they had broken: "notes/todo.md", ".env" and an empty field all answered
// "name must be one visible file or folder name". Each mistake asks for
// something different - choose the folder separately, pick a visible name, type
// anything at all - and the move guard above already insists on that
// distinction for its own two.
func validName(requested string) (string, error) {
	name := strings.TrimSpace(requested)
	if name == "" {
		return "", errors.New("choose a name")
	}
	// "." and ".." are covered by the same rule and want the same sentence: both
	// begin with a dot, and neither is a name this app will create.
	if strings.HasPrefix(name, ".") {
		return "", errors.New("a name cannot begin with a dot")
	}
	// filepath.Base answers the question for the platform - a backslash divides
	// on Windows and is an ordinary character here.
	if filepath.Base(name) != name {
		return "", errors.New("a name cannot contain a path separator")
	}
	return name, nil
}

// shortenNameInside bounds the name in a sentence this package did not write.
//
// The Trash refusal is AppKit's own - kept on purpose, because it names the file
// and explains the cause in the platform's words - and it embeds that name at
// whatever length it is. Every refusal composed here passes the name through
// shortName first; this one had no such step, so a 201 character name reached
// the reader's strip whole, 282 characters with the reason at the end of them.
//
// The name MDWN asked to trash is replaced with its short form rather than the
// sentence being parsed: the sentence is localised, and where it puts its quotes
// is not ours to assume.
func shortenNameInside(err error, name string) error {
	short := shortName(name)
	if short == name {
		return err
	}
	said := err.Error()
	replaced := strings.ReplaceAll(said, name, short)
	if replaced == said {
		return err
	}
	return errors.New(replaced)
}
