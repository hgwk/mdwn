package workspace

import "time"

// OnReplaced has each save tell what the document held before it, and when that
// was written. It is told once the save has landed, and must not hold it up.
func (s *Service) OnReplaced(told func(path string, before []byte, modified time.Time, after []byte)) {
	s.replaced = told
}

// DocumentPath is the document's path in the open folder, or why there is none.
func (s *Service) DocumentPath(path string) (string, error) { return s.resolveMarkdown(path) }
