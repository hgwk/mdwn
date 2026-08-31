package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

// A folder the account cannot read is deliberately not allowed to fail the whole
// scan - one unreadable folder somewhere in a large workspace must not stop the
// other folders from opening - and the scan kept no record of having passed over
// it. Measured in the running app on a folder at mode 000 holding one document:
// the row appeared, expanded, and showed nothing, which is exactly what an empty
// folder looks like. The count exists for the same reason SkippedLinks does -
// without it nothing tells the reader that a file they can see in Finder is
// missing here - except that this one is not on purpose.
func TestTheScanReportsAFolderItCouldNotRead(t *testing.T) {
	root := resolvedTempDir(t)
	locked := filepath.Join(root, "locked")
	if err := os.Mkdir(locked, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(locked, "inside.md"), []byte("# I\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "readable.md"), []byte("# R\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	denyReading(t, locked)

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	if snapshot.UnreadableFolders != 1 {
		t.Fatalf("unreadable folders: got %d, want 1", snapshot.UnreadableFolders)
	}
	// The rest of the workspace still opens: refusing the whole folder over one
	// unreadable corner of it would be worse than saying nothing.
	if len(snapshot.Tree) != 2 {
		t.Fatalf("the tree should still list both rows: %+v", snapshot.Tree)
	}
}

// One deeper in counts too - the reader is told about the folder they opened, not
// only its top level.
func TestAFolderItCouldNotReadDeeperInTheTreeIsCounted(t *testing.T) {
	root := resolvedTempDir(t)
	nested := filepath.Join(root, "sub")
	locked := filepath.Join(nested, "locked")
	if err := os.MkdirAll(locked, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(locked, "inside.md"), []byte("# I\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	denyReading(t, locked)

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	if snapshot.UnreadableFolders != 1 {
		t.Fatalf("unreadable folders: got %d, want 1", snapshot.UnreadableFolders)
	}
}

// Nothing to report is reported as nothing, so the frontend can ask one question.
func TestAWorkspaceItCanReadThroughoutReportsNone(t *testing.T) {
	root := resolvedTempDir(t)
	if err := os.Mkdir(filepath.Join(root, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "sub", "note.md"), []byte("# N\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	if snapshot.UnreadableFolders != 0 {
		t.Fatalf("unreadable folders: got %d, want 0", snapshot.UnreadableFolders)
	}
}

// A symbolic link and an unreadable folder are different facts and the reader is
// owed both separately: counting one as the other would have the footer say a
// document was passed over on purpose when it was not.
func TestALinkAndAnUnreadableFolderAreCountedApart(t *testing.T) {
	root := resolvedTempDir(t)
	outside := resolvedTempDir(t)
	if err := os.WriteFile(filepath.Join(outside, "target.md"), []byte("# T\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(outside, "target.md"), filepath.Join(root, "linked.md")); err != nil {
		t.Fatal(err)
	}
	locked := filepath.Join(root, "locked")
	if err := os.Mkdir(locked, 0o755); err != nil {
		t.Fatal(err)
	}
	denyReading(t, locked)

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	if snapshot.SkippedLinks != 1 || snapshot.UnreadableFolders != 1 {
		t.Fatalf("links %d and unreadable folders %d, want 1 and 1",
			snapshot.SkippedLinks, snapshot.UnreadableFolders)
	}
}

// Root reads everything, so there is no such folder to make on that account.
func denyReading(t *testing.T, path string) {
	t.Helper()
	if os.Geteuid() == 0 {
		t.Skip("root can read every folder, so there is no unreadable one to scan")
	}
	if err := os.Chmod(path, 0o000); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(path, 0o755) })
}
