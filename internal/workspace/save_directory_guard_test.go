package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// openPathDirectory is the second layer: callers reach it only after
// resolveWithinRoot has already refused an escaping path. Its whole value is
// holding if that first layer ever changes, so it has to refuse the same
// things - and it was only refusing an exact "..", not a path beginning with
// one.
func TestOpenPathDirectoryRefusesAnEscapingPath(t *testing.T) {
	root := resolvedTempDir(t)
	outside := filepath.Join(filepath.Dir(root), "outside")
	if err := os.MkdirAll(outside, 0o755); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(outside) })
	if err := os.WriteFile(filepath.Join(outside, "note.md"), []byte("# out\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	escaping := filepath.Join(root, "..", "outside", "note.md")
	directory, base, err := service.openPathDirectory(escaping)
	if directory != nil {
		_ = directory.Close()
	}

	if err == nil {
		t.Fatalf("opened a directory outside the workspace, base %q", base)
	}
	if !strings.Contains(err.Error(), "outside the workspace") {
		t.Fatalf("unexpected refusal: %v", err)
	}
}
