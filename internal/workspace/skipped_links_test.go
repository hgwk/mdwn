package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

// The scan neither displays nor follows symbolic links, which is deliberate, and
// it said nothing about having done so. A folder holding five notes and two
// symlinked ones listed five rows, and nothing anywhere accounted for the other
// two: the reader could see them in Finder and not in MDWN.
func TestTheScanReportsTheLinksItPassedOver(t *testing.T) {
	root := resolvedTempDir(t)
	outside := resolvedTempDir(t)
	if err := os.WriteFile(filepath.Join(outside, "target.md"), []byte("# T\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "real.md"), []byte("# R\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"one.md", "two.md"} {
		if err := os.Symlink(filepath.Join(outside, "target.md"), filepath.Join(root, name)); err != nil {
			t.Fatal(err)
		}
	}

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	if len(snapshot.Tree) != 1 || snapshot.Tree[0].Name != "real.md" {
		t.Fatalf("the tree should list only the real document: %+v", snapshot.Tree)
	}
	if snapshot.SkippedLinks != 2 {
		t.Fatalf("skipped links: got %d, want 2", snapshot.SkippedLinks)
	}
}

// A linked folder is passed over for the same reason and counts the same way.
func TestALinkedFolderCountsAsPassedOver(t *testing.T) {
	root := resolvedTempDir(t)
	outside := resolvedTempDir(t)
	if err := os.Mkdir(filepath.Join(outside, "notes"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(outside, "notes"), filepath.Join(root, "notes")); err != nil {
		t.Fatal(err)
	}

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	if snapshot.SkippedLinks != 1 {
		t.Fatalf("skipped links: got %d, want 1", snapshot.SkippedLinks)
	}
}

// Links inside a subfolder are counted too - the reader is told about the folder
// they opened, not only its top level.
func TestLinksDeeperInTheTreeAreCounted(t *testing.T) {
	root := resolvedTempDir(t)
	outside := resolvedTempDir(t)
	nested := filepath.Join(root, "sub")
	if err := os.Mkdir(nested, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(outside, "target.md"), []byte("# T\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(outside, "target.md"), filepath.Join(nested, "deep.md")); err != nil {
		t.Fatal(err)
	}

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	if snapshot.SkippedLinks != 1 {
		t.Fatalf("skipped links: got %d, want 1", snapshot.SkippedLinks)
	}
}

// Nothing to report is reported as nothing, so the frontend can ask one question.
func TestAWorkspaceWithNoLinksReportsNone(t *testing.T) {
	root := resolvedTempDir(t)
	if err := os.WriteFile(filepath.Join(root, "real.md"), []byte("# R\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	if snapshot.SkippedLinks != 0 {
		t.Fatalf("skipped links: got %d, want 0", snapshot.SkippedLinks)
	}
}
