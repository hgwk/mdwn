package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

// A count the footer can state, kept apart from the symbolic links for the same
// reason those were: a pipe is not a link, and saying so would be wrong.
func TestAWorkspaceOfOrdinaryFilesSkipsNothing(t *testing.T) {
	root := resolvedTempDir(t)
	if err := os.WriteFile(filepath.Join(root, "plain.md"), []byte("# p\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatal(err)
	}
	if snapshot.SkippedEntries != 0 {
		t.Fatalf("skipped entries: got %d, want 0", snapshot.SkippedEntries)
	}
}
