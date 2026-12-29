package workspace

import (
	"path/filepath"
	"slices"
)

// leftFoldersKept is how many folders are remembered after another was opened.
const leftFoldersKept = 4

// leftFolder is a folder that was open: what was known of its documents then,
// so what changed while it was away is told when it is opened again.
type leftFolder struct {
	root, real, identity string
	known                map[string]knownDocument
}

// leave remembers the open folder, which another is about to replace. In
// memory only.
func (s *Service) leave() {
	if s.known == nil || s.rootIdentity == "" {
		return
	}
	s.left = slices.DeleteFunc(s.left, func(folder leftFolder) bool { return folder.root == s.root })
	s.left = append(s.left, leftFolder{root: s.root, real: s.rootReal, identity: s.rootIdentity, known: s.known})
}

// comeBack takes up what was known of the folder now open, if it was open
// before and is still that folder. Otherwise its first listing starts afresh.
// Only the last few others are kept.
func (s *Service) comeBack() {
	s.known = nil
	s.left = slices.DeleteFunc(s.left, func(folder leftFolder) bool {
		if folder.root != s.root {
			return false
		}
		if folder.identity == s.rootIdentity {
			s.known = folder.known
		}
		return true
	})
	if over := len(s.left) - leftFoldersKept; over > 0 {
		s.left = slices.Delete(s.left, 0, over)
	}
}

// ContinueFrom gives a service that has just opened a folder what the one it
// replaces remembers, and marks in the listing what changed since that folder
// was last open.
func (s *Service) ContinueFrom(previous *Service, opened *Snapshot) {
	previous.leave()
	s.left = previous.left
	s.replaced = previous.replaced
	s.comeBack()
	s.noteOutsideChanges(opened.Tree)
	s.rememberSnapshot(*opened)
}

// knowOwn records a document this service wrote, in the open folder and in
// every folder left that holds it too: one may be inside another.
func (s *Service) knowOwn(path string, document knownDocument) {
	if s.known != nil {
		s.known[path] = document
	}
	relative, err := filepath.Rel(s.root, path)
	if err != nil {
		return
	}
	real := filepath.Join(s.rootReal, relative)
	for _, folder := range s.left {
		if relative, err := filepath.Rel(folder.real, real); err == nil && !relativePathEscapes(relative) {
			folder.known[filepath.Join(folder.root, relative)] = document
		}
	}
}
