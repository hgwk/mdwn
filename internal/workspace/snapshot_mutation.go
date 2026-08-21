package workspace

import (
	"errors"
	"fmt"
	"path/filepath"
)

func finishCreatedFolder(
	before Snapshot, parent, path, name string, refresh func() (Snapshot, error),
	identities ...string,
) CreateFolderResult {
	identity := firstIdentity(identities)
	after, err := refresh()
	if err == nil {
		if identity == "" {
			return CreateFolderResult{
				Workspace: after, Path: path, Applied: true,
				Warning: fmt.Sprintf("%q was created, but its identity could not be verified", name),
			}
		}
		if snapshotEntryIdentity(after.Tree, path) != identity {
			return CreateFolderResult{
				Workspace: after, Path: path, Applied: true,
				Warning: fmt.Sprintf("%q was created, but changed before it could be verified", name),
			}
		}
		return CreateFolderResult{Workspace: after, Path: path, Identity: identity, Applied: true}
	}
	patched, patchedOK := addFolderSnapshot(before, parent, Entry{
		Name: name, Path: path, Relative: relativeEntryPath(before.Path, path), IsDir: true, Identity: identity,
	})
	if !patchedOK {
		patched = before
	}
	return CreateFolderResult{
		Workspace: patched, Path: path, Identity: identity, Applied: true,
		Warning: fmt.Sprintf("%q was created, but the workspace could not be refreshed: %s",
			name, safeRefreshDetail(err)),
	}
}

func finishCreatedDocument(
	before Snapshot, document Document, refresh func() (Snapshot, error),
	identities ...string,
) DocumentMutationResult {
	identity := firstIdentity(identities)
	if identity == "" {
		identity = document.Identity
	}
	after, err := refresh()
	if err == nil {
		currentIdentity := snapshotEntryIdentity(after.Tree, document.Path)
		if identity == "" {
			document.Identity = ""
			return DocumentMutationResult{
				Workspace: after, Document: document, Applied: true,
				Warning: fmt.Sprintf("%q was created, but its identity could not be verified",
					document.Name),
			}
		}
		if identity != "" && currentIdentity != identity {
			document.Identity = ""
			return DocumentMutationResult{
				Workspace: after, Document: document, Applied: true,
				Warning: fmt.Sprintf("%q was created, but changed before it could be verified",
					document.Name),
			}
		}
		document.Identity = identity
		return DocumentMutationResult{
			Workspace: after, Document: document, Identity: identity, Applied: true,
		}
	}
	parent := filepath.Dir(document.Path)
	patched, patchedOK := addSnapshotEntry(before, parent, Entry{
		Name: document.Name, Path: document.Path, Relative: relativeEntryPath(before.Path, document.Path),
		Identity: identity,
	})
	if !patchedOK {
		patched = before
	}
	document.Identity = identity
	return DocumentMutationResult{
		Workspace: patched, Document: document, Identity: identity, Applied: true,
		Warning: fmt.Sprintf("%q was created, but the workspace could not be refreshed: %s",
			document.Name, safeRefreshDetail(err)),
	}
}

func firstIdentity(identities []string) string {
	if len(identities) > 0 {
		return identities[0]
	}
	return ""
}

func snapshotEntryIdentity(entries []Entry, path string) string {
	for _, entry := range entries {
		if entry.Path == path {
			return entry.Identity
		}
		if identity := snapshotEntryIdentity(entry.Children, path); identity != "" {
			return identity
		}
	}
	return ""
}

func finishRenamedEntry(
	before Snapshot, oldPath, newPath string, isDir bool, refresh func() (Snapshot, error),
) RenameResult {
	after, err := refresh()
	if err == nil {
		return RenameResult{
			Workspace: after, OldPath: oldPath, NewPath: newPath, IsDir: isDir, Applied: true,
		}
	}
	patched, patchedOK := moveSnapshotEntry(before, oldPath, newPath)
	if !patchedOK {
		patched = before
	}
	return RenameResult{
		Workspace: patched, OldPath: oldPath, NewPath: newPath, IsDir: isDir, Applied: true,
		Warning: fmt.Sprintf("%q was changed, but the workspace could not be refreshed: %s",
			filepath.Base(oldPath), safeRefreshDetail(err)),
	}
}

func finishTrashedEntry(
	before Snapshot, path string, isDir bool, refresh func() (Snapshot, error),
) TrashResult {
	after, err := refresh()
	if err == nil {
		return TrashResult{Workspace: after, Path: path, IsDir: isDir, Applied: true}
	}
	patched, _ := removeSnapshotEntry(before, path)
	return TrashResult{
		Workspace: patched, Path: path, IsDir: isDir, Applied: true,
		Warning: fmt.Sprintf("%q was moved to Trash, but the workspace could not be refreshed: %s",
			filepath.Base(path), safeRefreshDetail(err)),
	}
}

func finishFinderMutation(
	before Snapshot, path string, label *int, refresh func() (Snapshot, error),
) EntryMutationResult {
	after, err := refresh()
	if err == nil {
		return EntryMutationResult{Workspace: after, Path: path, Applied: true}
	}
	patched := before
	if label != nil {
		patched.Tree = cloneEntries(before.Tree)
		_ = patchSnapshotLabel(patched.Tree, path, *label)
	}
	return EntryMutationResult{
		Workspace: patched, Path: path, Applied: true,
		Warning: fmt.Sprintf("%q was changed, but the workspace could not be refreshed: %s",
			filepath.Base(path), safeRefreshDetail(err)),
	}
}

func safeRefreshDetail(err error) string {
	for _, safe := range []error{
		ErrParentMissing, ErrWorkspaceMissing, ErrWorkspaceUnavailable, ErrWorkspaceReplaced,
		errScanChanged,
	} {
		if errors.Is(err, safe) {
			return err.Error()
		}
	}
	return "the folder list is temporarily unavailable"
}
