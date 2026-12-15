package workspace

import (
	"errors"
	"os"
	"sync"
)

// scanWorkers is how many folders are scanned at once. A scan is almost all
// waiting on the file system - a folder costs about ten calls whatever it
// holds - and one folder at a time took 140ms over the 3,000 folders of this
// repository, every time a change on disk asked the tree to be read again.
const scanWorkers = 8

// folderScan is one scan of a workspace, shared by the folders scanned at once.
type folderScan struct {
	root                           string
	mu                             sync.Mutex
	skipped, unreadable, irregular *int
	// slots holds a place for each folder scanned beside the one that asked;
	// a folder that finds none free scans its subfolder itself.
	slots chan struct{}
}

func (s *folderScan) tally(count *int) {
	s.mu.Lock()
	*count++
	s.mu.Unlock()
}

// childScan is a folder a scan listed, waiting to be opened and scanned.
type childScan struct {
	at            int // its place in the parent's entries
	name          string
	relative      string
	inspected     inspectedEntry
	identityKnown bool
	label         int
	labelKnown    bool
}

type childResult struct {
	entries []Entry
	label   int
	err     error
}

// children scans the listed subfolders, as many at once as there are slots,
// and gives each one's result in the order they were listed.
func (s *folderScan) children(parent *saveDirectory, jobs []childScan) []childResult {
	results := make([]childResult, len(jobs))
	var running sync.WaitGroup
	for index, job := range jobs {
		select {
		case s.slots <- struct{}{}:
			running.Add(1)
			go func() {
				defer running.Done()
				defer func() { <-s.slots }()
				results[index] = s.child(parent, job)
			}()
		default:
			results[index] = s.child(parent, job)
		}
	}
	running.Wait()
	return results
}

// child opens one subfolder through its parent, checks it is the folder the
// parent listed, and scans it. The folder is held open only while it is
// scanned, so a folder of a thousand subfolders does not hold a thousand open.
func (s *folderScan) child(parent *saveDirectory, job childScan) childResult {
	directory, err := parent.openChildDirectory(job.name)
	if err != nil {
		if errors.Is(err, os.ErrPermission) {
			// One folder the account cannot read must not fail the scan of
			// every other folder, and passing over it silently left a row
			// that expands to nothing - exactly what an empty folder looks
			// like. Measured in the running app at mode 000 with a document
			// inside it.
			s.tally(s.unreadable)
			return childResult{}
		}
		if errors.Is(err, os.ErrNotExist) || isNotDirectoryError(err) || isSymlinkTraversalError(err) {
			return childResult{err: errScanChanged}
		}
		return childResult{err: err}
	}
	defer directory.Close()
	if job.identityKnown {
		handle, identityErr := inspectOpenFile(directory.file, true)
		if identityErr != nil || !sameInspectedEntry(job.inspected, handle) {
			return childResult{err: errScanChanged}
		}
	}
	label := job.label
	if !job.labelKnown {
		label = finderLabelFromFile(directory.file)
	}
	entries, err := s.folder(job.relative, directory)
	if err != nil && !errors.Is(err, os.ErrPermission) {
		return childResult{err: err}
	}
	return childResult{entries: entries, label: label}
}
