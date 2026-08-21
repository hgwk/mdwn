package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

var errScanChanged = errors.New("workspace changed while it was being scanned")

func scanStableWorkspace(
	root, realRoot string, expectedInfo os.FileInfo, expectedIdentity string,
	initial *saveDirectory,
) ([]Entry, error) {
	return scanStableWorkspaceWith(
		root, realRoot, expectedInfo, expectedIdentity, initial, scanStableDirectory,
	)
}

func scanStableWorkspaceWith(
	root, realRoot string, expectedInfo os.FileInfo, expectedIdentity string,
	initial *saveDirectory,
	scan func(string, string, *saveDirectory) ([]Entry, error),
) ([]Entry, error) {
	for attempt := 0; attempt < 3; attempt++ {
		directory := initial
		closeDirectory := false
		if attempt > 0 {
			var err error
			directory, err = openStableDirectoryAtIdentity(realRoot, ".", expectedInfo)
			if err != nil {
				return nil, err
			}
			closeDirectory = true
		}
		if expectedIdentity != "" {
			opened, err := inspectOpenFile(directory.file, true)
			if err != nil || opened.identity != expectedIdentity {
				if closeDirectory {
					_ = directory.Close()
				}
				return nil, errWorkspaceRootChanged
			}
		}
		tree, err := scan(root, ".", directory)
		if closeDirectory {
			_ = directory.Close()
		}
		if !errors.Is(err, errScanChanged) {
			return tree, err
		}
	}
	return nil, fmt.Errorf("workspace changed repeatedly while refreshing: %w", errScanChanged)
}

func scanStableDirectory(root, relative string, directory *saveDirectory) ([]Entry, error) {
	items, err := directory.file.ReadDir(-1)
	if err != nil {
		return nil, err
	}
	entries := make([]Entry, 0, len(items))
	for _, item := range items {
		if strings.HasPrefix(item.Name(), ".") {
			continue
		}
		if unsupportedScanType(item.Type()) {
			continue
		}
		inspected, inspectErr := inspectEntryIdentity(directory, item.Name())
		identityKnown := inspectErr == nil
		if inspectErr != nil && !errors.Is(inspectErr, errStableEntryIdentityUnavailable) {
			if errors.Is(inspectErr, os.ErrNotExist) {
				return nil, errScanChanged
			}
			if errors.Is(inspectErr, errSymbolicLinksUnsupported) {
				continue
			}
			if !errors.Is(inspectErr, os.ErrPermission) && !isTransientIdentityError(inspectErr) {
				return nil, inspectErr
			}
		}
		isDir := item.IsDir()
		if identityKnown {
			isDir = inspected.isDir
		}
		path := filepath.Join(root, relative, item.Name())
		entryRelative := filepath.Join(relative, item.Name())
		if relative == "." {
			entryRelative = item.Name()
		}
		if isDir {
			entry := Entry{Name: item.Name(), Path: path, Relative: entryRelative, IsDir: true}
			if identityKnown {
				entry.Identity = inspected.identity
			}
			child, openErr := directory.openChildDirectory(item.Name())
			if openErr == nil {
				validChild := true
				if identityKnown {
					handleEntry, identityErr := inspectOpenFile(child.file, true)
					validChild = identityErr == nil && sameInspectedEntry(inspected, handleEntry)
				}
				if validChild {
					entry.Label = finderLabelFromFile(child.file)
					var childErr error
					entry.Children, childErr = scanStableDirectory(root, entryRelative, child)
					if childErr != nil && !errors.Is(childErr, os.ErrPermission) {
						_ = child.Close()
						return nil, childErr
					}
				}
				_ = child.Close()
				if !validChild {
					return nil, errScanChanged
				}
			} else if !errors.Is(openErr, os.ErrPermission) {
				if errors.Is(openErr, os.ErrNotExist) || isNotDirectoryError(openErr) ||
					isSymlinkTraversalError(openErr) {
					return nil, errScanChanged
				}
				return nil, openErr
			}
			if identityKnown {
				current, currentErr := inspectEntryIdentity(directory, item.Name())
				if currentErr != nil || !sameInspectedEntry(inspected, current) {
					return nil, errScanChanged
				}
			}
			entries = append(entries, entry)
		} else if isMarkdown(path) {
			entry := Entry{Name: item.Name(), Path: path, Relative: entryRelative}
			if identityKnown {
				entry.Identity = inspected.identity
			}
			if identityKnown {
				file, openErr := directory.openFile(item.Name(), false)
				if openErr == nil {
					handleEntry, identityErr := inspectOpenFile(file, false)
					if identityErr != nil || !sameInspectedEntry(inspected, handleEntry) {
						_ = file.Close()
						return nil, errScanChanged
					}
					entry.Label = finderLabelFromFile(file)
					_ = file.Close()
				}
				current, currentErr := inspectEntryIdentity(directory, item.Name())
				if currentErr != nil || !sameInspectedEntry(inspected, current) {
					return nil, errScanChanged
				}
			}
			entries = append(entries, entry)
		}
	}
	sortWorkspaceEntries(entries)
	return entries, nil
}
