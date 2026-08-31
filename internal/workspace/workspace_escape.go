package workspace

import (
	"path/filepath"
	"strings"
)

// relativePathEscapes reports whether a path relative to the workspace root
// leads out of it.
//
// ".." alone is not the only way out: "../elsewhere/note.md" escapes too, and
// openStableDirectory would happily walk that ".." with openat. The tempting
// short version, HasPrefix(relative, ".."), is the wrong one - "..plans.md" is
// an ordinary document name sitting inside the workspace, and a rule written
// that way turns it away.
//
// Two layers ask this question, resolveWithinRoot on the way in and
// relativeWorkspacePath again before the directory walk, and that is deliberate:
// the second refuses what the first does. They ask it here so that two layers
// cannot become two rules.
func relativePathEscapes(relative string) bool {
	return relative == ".." || strings.HasPrefix(relative, ".."+string(filepath.Separator))
}
