package workspace

import (
	"os"
	"path/filepath"
	"strconv"
)

// documentStamp is what a listing sees of a document's text without reading it.
type documentStamp struct {
	modified, size int64
}

func (stamp documentStamp) String() string {
	return strconv.FormatInt(stamp.modified, 36) + "." + strconv.FormatInt(stamp.size, 36)
}

// knownDocument is a document as this service last listed or wrote it.
type knownDocument struct {
	stamp    documentStamp
	identity string
	created  string
	outside  string // see Entry.Outside
}

// noteOutsideChanges marks the documents in a listing that another program
// changed or made since the last one. What the service wrote itself is known
// already, and a document that only moved is the one it was: a move keeps its
// identity and its stamp, so neither MDWN's moves nor another program's count.
//
// The first listing of a folder is what the others are compared with, or what
// was known when the folder was left, if it was open before. A system
// that gives no stamp marks nothing.
func (s *Service) noteOutsideChanges(tree []Entry) {
	first := s.known == nil
	next := make(map[string]knownDocument, len(s.known))
	var moved map[string]knownDocument // by identity, made when a path is new
	var visit func([]Entry)
	visit = func(entries []Entry) {
		for index := range entries {
			entry := &entries[index]
			if entry.IsDir {
				visit(entry.Children)
				continue
			}
			if entry.stamp == (documentStamp{}) {
				continue
			}
			now := knownDocument{stamp: entry.stamp, identity: entry.Identity, created: entry.Created}
			before, found := s.known[entry.Path]
			if !found && !first {
				if moved == nil {
					moved = s.knownByIdentity()
				}
				before, found = moved[entry.Identity]
				found = found && before.created == entry.Created
			}
			switch {
			case found && before.stamp == now.stamp:
				now.outside = before.outside
			case !first:
				now.outside = now.stamp.String()
			}
			entry.Outside = now.outside
			next[entry.Path] = now
		}
	}
	visit(tree)
	s.known = next
}

func (s *Service) knownByIdentity() map[string]knownDocument {
	byIdentity := make(map[string]knownDocument, len(s.known))
	for _, document := range s.known {
		if document.identity != "" {
			byIdentity[document.identity] = document
		}
	}
	return byIdentity
}

// knowOwnWrite records a document this service has just written through file,
// before the next listing finds it.
func (s *Service) knowOwnWrite(path string, directory *saveDirectory, file *os.File) {
	if info, err := file.Stat(); err == nil {
		s.knowOwnStamp(path, directory, info)
	}
}

// knowOwnStamp takes the stamp from what was written, so a write by another
// program since then is still told. Which entry it is comes from the folder:
// without that, a document renamed before the next listing would be a new one.
func (s *Service) knowOwnStamp(path string, directory *saveDirectory, written os.FileInfo) {
	document := knownDocument{stamp: documentStamp{modified: written.ModTime().UnixNano(), size: written.Size()}}
	if entry, err := inspectEntryIdentity(directory, filepath.Base(path)); err == nil {
		document.identity, document.created = entry.identity, entry.created
	}
	s.knowOwn(path, document)
}
