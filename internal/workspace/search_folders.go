package workspace

import "path/filepath"

// searchBatchSize bounds how many documents of one folder are read under one
// open of it. Opening a folder through the checked path walks down from the
// root a component at a time, which cost more than reading a short document,
// so documents share it; the bound keeps a folder of thousands of notes spread
// over every worker rather than read by one.
const searchBatchSize = 32

// searchBatch is documents of one folder, by their place in the tree's order.
type searchBatch struct {
	folder  string // relative to the workspace root
	indexes []int
}

// searchBatches groups the documents by folder in the order the tree lists
// them, so the batches handed out first hold the documents shown first. A path
// that does not lie inside the root is left out and so counts as not searched.
func (s *Service) searchBatches(entries []Entry) []searchBatch {
	var batches []searchBatch
	open := map[string]int{} // folder → its batch still taking documents
	for index, entry := range entries {
		relative, err := filepath.Rel(s.root, entry.Path)
		if err != nil || relativePathEscapes(relative) {
			continue
		}
		folder := filepath.Dir(relative)
		at, taking := open[folder]
		if !taking || len(batches[at].indexes) == searchBatchSize {
			at = len(batches)
			open[folder] = at
			batches = append(batches, searchBatch{folder: folder})
		}
		batches[at].indexes = append(batches[at].indexes, index)
	}
	return batches
}

// searchBatchDocuments opens the batch's folder once and searches each of its
// documents, calling done with each result in turn; it stops when done says
// to. A folder that cannot be opened leaves its documents unsearched, as one
// document that cannot be read is passed over.
func (s *Service) searchBatchDocuments(
	batch searchBatch, entries []Entry, wanted string, done func(index int, matches []SearchMatch) bool,
) {
	directory, err := openStableDirectoryAtIdentity(s.rootReal, batch.folder, s.rootInfo)
	if err != nil {
		for _, index := range batch.indexes {
			if !done(index, nil) {
				return
			}
		}
		return
	}
	defer directory.Close()
	for _, index := range batch.indexes {
		entry := entries[index]
		document, _, err := readDocumentIn(directory, filepath.Base(entry.Path), entry.Path, openRefusal, false)
		var matches []SearchMatch
		if err == nil {
			matches = matchLines(entry, document.Content, wanted)
		}
		if !done(index, matches) {
			return
		}
	}
}
