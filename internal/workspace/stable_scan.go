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
) ([]Entry, int, int, int, error) {
	skipped := 0
	unreadable := 0
	irregular := 0
	tree, err := scanStableWorkspaceWith(
		root, realRoot, expectedInfo, expectedIdentity, initial,
		func(scanRoot, relative string, directory *saveDirectory) ([]Entry, error) {
			// Only ever called for the top of an attempt; the recursion below
			// happens inside scanStableDirectory. A retry rescans everything, so
			// this is where the tallies start over rather than doubling.
			if relative == "." {
				skipped = 0
				unreadable = 0
				irregular = 0
			}
			return scanStableDirectory(scanRoot, relative, directory, &skipped, &unreadable, &irregular)
		},
	)
	return tree, skipped, unreadable, irregular, err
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
	// The folder, what happened, and that it is worth another try. It used to say
	// "workspace changed repeatedly while refreshing: workspace changed while it
	// was being scanned" - one fact stated twice, naming no folder, and claiming
	// "refreshing" when this same scan is what opening a folder runs too. A notes
	// folder in iCloud Drive or Dropbox does change underneath a scan, and there
	// the useful thing to say is that trying again usually works, because it
	// usually does.
	return nil, scanGaveUp{name: workspaceName(root)}
}

func scanStableDirectory(
	root, relative string, directory *saveDirectory, skipped, unreadable, irregular *int,
) ([]Entry, error) {
	scan := &folderScan{
		root: root, skipped: skipped, unreadable: unreadable, irregular: irregular,
		slots: make(chan struct{}, scanWorkers-1),
	}
	return scan.folder(relative, directory)
}

// folder lists one folder and, once its own entries are read, scans its
// subfolders - several at once - and checks each is still the one it listed.
func (s *folderScan) folder(relative string, directory *saveDirectory) ([]Entry, error) {
	root := s.root
	items, err := directory.file.ReadDir(-1)
	if err != nil {
		return nil, err
	}
	// Where the folder can say at once what each entry is, it does; an entry it
	// did not cover, or a folder that could not say, is inspected one by one.
	known, _ := readFolderAttributes(directory)
	entries := make([]Entry, 0, len(items))
	var subfolders []childScan
	for _, item := range items {
		if strings.HasPrefix(item.Name(), ".") {
			if item.Type().IsRegular() {
				clearLeftSave(directory, item.Name())
			}
			continue
		}
		if unsupportedScanType(item.Type()) {
			s.tally(s.skipped)
			continue
		}
		// Not a real file and not a real folder. Listing one would mean opening
		// it below, to read its label and check its identity, and opening a named
		// pipe waits for a writer: measured, a workspace holding one never
		// finished opening at all. Counted apart from the links because a pipe is
		// not a link and saying so would be wrong.
		if irregularScanType(item.Type()) {
			s.tally(s.irregular)
			continue
		}
		attributes, looked := known[item.Name()]
		inspected, inspectErr := attributes.inspected, error(nil)
		if !looked {
			inspected, inspectErr = inspectEntryIdentity(directory, item.Name())
		}
		identityKnown := inspectErr == nil
		if inspectErr != nil && !errors.Is(inspectErr, errStableEntryIdentityUnavailable) {
			if errors.Is(inspectErr, os.ErrNotExist) {
				return nil, errScanChanged
			}
			if errors.Is(inspectErr, errSymbolicLinksUnsupported) {
				s.tally(s.skipped)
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
				entry.Created = inspected.created
			}
			subfolders = append(subfolders, childScan{
				at: len(entries), name: item.Name(), relative: entryRelative,
				inspected: inspected, identityKnown: identityKnown,
				label: attributes.label, labelKnown: looked,
			})
			entries = append(entries, entry)
		} else if isMarkdown(path) {
			entry := Entry{Name: item.Name(), Path: path, Relative: entryRelative}
			if identityKnown {
				entry.Identity = inspected.identity
				entry.Created = inspected.created
				entry.stamp = inspected.stamp
				entry.Modified = inspected.stamp.modified / 1e6
			}
			if looked {
				// Identity and label came from one look at this entry.
				entry.Label = attributes.label
			} else if identityKnown {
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
	for index, result := range s.children(directory, subfolders) {
		if result.err != nil {
			return nil, result.err
		}
		job := subfolders[index]
		entries[job.at].Children = result.entries
		entries[job.at].Label = result.label
		// Still the folder listed, now that everything inside it has been read.
		if job.identityKnown {
			current, currentErr := inspectEntryIdentity(directory, job.name)
			if currentErr != nil || !sameInspectedEntry(job.inspected, current) {
				return nil, errScanChanged
			}
		}
	}
	sortWorkspaceEntries(entries)
	return entries, nil
}

// Carries errScanChanged for anything that asks, without repeating its wording:
// wrapping it with %w printed the sentinel's own sentence after this one, which
// is how the message came to say the same thing twice in the first place.
type scanGaveUp struct{ name string }

func (e scanGaveUp) Error() string {
	return fmt.Sprintf("%q kept changing while MDWN was reading it. Try again", e.name)
}

func (scanGaveUp) Unwrap() error { return errScanChanged }
