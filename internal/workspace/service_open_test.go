package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestOpenReadAndSave(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("# Before\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	service := NewService()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshot.Tree) != 1 || snapshot.Tree[0].Name != "note.md" {
		t.Fatalf("unexpected tree: %#v", snapshot.Tree)
	}

	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	saved, err := service.Save(path, "# After\n", document.Version, document.Identity)
	if err != nil {
		t.Fatal(err)
	}
	if saved.Content != "# After\n" || saved.Version == document.Version {
		t.Fatalf("unexpected saved document: %#v", saved)
	}
}

func TestOpenFileUsesContainingFolderAsWorkspace(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "opened.md")
	if err := os.WriteFile(path, []byte("# Opened"), 0o644); err != nil {
		t.Fatal(err)
	}
	opened, err := NewService().OpenFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if opened.Workspace.Path != root || opened.Document.Path != path {
		t.Fatalf("unexpected opened file: %#v", opened)
	}
}

func TestOpenIncludesMarkdownInConventionallyNamedDirectories(t *testing.T) {
	root := t.TempDir()
	mustWrite(t, filepath.Join(root, "note.md"), "# Note\n")
	mustWrite(t, filepath.Join(root, "node_modules", "pkg", "README.md"), "# Dep\n")
	mustWrite(t, filepath.Join(root, "vendor", "lib", "README.md"), "# Vendored\n")

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshot.Tree) != 3 || snapshot.Tree[0].Name != "node_modules" || snapshot.Tree[1].Name != "vendor" || snapshot.Tree[2].Name != "note.md" {
		t.Fatalf("unexpected tree: %#v", snapshot.Tree)
	}
	if snapshot.Tree[0].Children[0].Children[0].Name != "README.md" || snapshot.Tree[1].Children[0].Children[0].Name != "README.md" {
		t.Fatalf("markdown inside named folders must stay visible: %#v", snapshot.Tree)
	}
}

// The decision above has a counterpart with no test. node_modules and vendor are
// deliberately kept, and entries whose name starts with a dot are deliberately
// dropped - by one bare line in the scan with nothing beside it saying so.
//
// It is the line that keeps .git out. A repository opened as a workspace holds
// tens of thousands of objects under there, none of them written by the reader,
// and losing this would not fail anything: the tree would simply fill with them
// and the scan would walk every one. Measured on this repo, the scan reads 2270
// folders as it is.
func TestOpenSkipsEntriesWhoseNameStartsWithADot(t *testing.T) {
	root := t.TempDir()
	mustWrite(t, filepath.Join(root, "note.md"), "# Note\n")
	mustWrite(t, filepath.Join(root, ".git", "objects", "buried.md"), "# Not the reader's\n")
	mustWrite(t, filepath.Join(root, ".hidden.md"), "# Also not shown\n")
	mustWrite(t, filepath.Join(root, "visible", ".dotted", "deep.md"), "# Nested and dotted\n")

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatal(err)
	}

	names := []string{}
	var walk func([]Entry)
	walk = func(entries []Entry) {
		for _, entry := range entries {
			names = append(names, entry.Name)
			walk(entry.Children)
		}
	}
	walk(snapshot.Tree)
	for _, name := range names {
		if strings.HasPrefix(name, ".") {
			t.Errorf("a dotted entry reached the tree: %q, whole tree %v", name, names)
		}
	}
	// And the rest of the folder is still there, so this is a skip and not a
	// refusal to scan.
	if len(names) != 2 || names[0] != "visible" || names[1] != "note.md" {
		t.Fatalf("expected the visible folder and document, got %v", names)
	}
}

func TestOpenKeepsUnreadableDirectoriesVisible(t *testing.T) {
	root := t.TempDir()
	mustWrite(t, filepath.Join(root, "note.md"), "# Note\n")
	locked := filepath.Join(root, "locked")
	mustWrite(t, filepath.Join(locked, "hidden.md"), "# Hidden\n")
	if err := os.Chmod(locked, 0o000); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(locked, 0o755) })

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatal(err)
	}

	var names []string
	for _, entry := range snapshot.Tree {
		names = append(names, entry.Name)
	}
	if len(names) != 2 || names[0] != "locked" {
		t.Fatalf("an unreadable directory should still be listed, got %v", names)
	}
}

// ENOENT cannot distinguish a deleted folder from an unmounted volume. Keep the
// remembered path in both cases; an existing non-directory is the only state we
// can safely say will never become this workspace.
func TestOpenDoesNotCallAnAbsentWorkspacePermanentlyMissing(t *testing.T) {
	root := resolvedTempDir(t)

	_, err := NewService().Open(filepath.Join(root, "never-existed"))
	if !errors.Is(err, ErrWorkspaceUnavailable) {
		t.Fatalf("an absent path should remain recoverable: %v", err)
	}
	if errors.Is(err, ErrWorkspaceMissing) {
		t.Fatalf("an absent volume was called permanently missing: %v", err)
	}

	locked := filepath.Join(root, "locked")
	if err := os.Mkdir(locked, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(locked, "note.md"), []byte("# n\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(locked, 0o000); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(locked, 0o755) })

	_, err = NewService().Open(locked)
	if err == nil {
		t.Fatal("expected a refusal for an unreadable folder")
	}
	if !errors.Is(err, ErrWorkspaceUnavailable) || errors.Is(err, ErrWorkspaceMissing) {
		t.Fatalf("an unreadable folder should be unavailable, not missing: %v", err)
	}
}

// A remembered path that points at a file will never become a workspace, so the
// caller has to be able to forget it instead of failing on every launch.
func TestOpenTreatsANonFolderAsSomethingToForget(t *testing.T) {
	root := resolvedTempDir(t)
	file := filepath.Join(root, "note.md")
	if err := os.WriteFile(file, []byte("# n\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	_, err := NewService().Open(file)

	if !errors.Is(err, ErrWorkspaceMissing) {
		t.Fatalf("a file is not a workspace and never will be: %v", err)
	}
	if strings.Contains(err.Error(), root) {
		t.Fatalf("leaks an absolute path: %v", err)
	}
}

// A workspace root whose own name is Korean, opened by the spelling the reader's
// path carries rather than the one on disk. The frontend needed fixing for this -
// it compared paths by bytes and lost a favorite - and this side was left
// unchased with a note saying the two sources agree today. They do, and this is
// why: the root is opened once and held as a handle and an identity, the tree's
// paths are built from the spelling it was opened by, so everything Rel compares
// is internally consistent, and the segment names go to openat where the
// filesystem resolves either spelling.
// Written as escapes so nothing between an editor and this file can flatten one
// spelling into the other. Two attempts at this were written as literal
// characters and one of them was flattened in transit, so the test compared a
// name against itself and passed. The check below is what actually caught it and
// is what keeps catching it; the escapes are so the source cannot be quietly
// renormalised by a tool that means well.
const (
	koreanComposed   = "\uBCF4\uB3C4\uC790\uB8CC"                         // 보도자료 as four syllables
	koreanDecomposed = "\u1107\u1169\u1103\u1169\u110C\u1161\u1105\u116D" // the same word as eight jamo
)

func TestAWorkspaceRootNamedInKoreanOpensEitherSpelling(t *testing.T) {
	if len(koreanComposed) == len(koreanDecomposed) {
		t.Fatalf("the two spellings are the same string, so this measures nothing")
	}
	base := resolvedTempDir(t)
	rootOnDisk := filepath.Join(base, koreanDecomposed)
	if err := os.Mkdir(rootOnDisk, 0o755); err != nil {
		t.Fatal(err)
	}
	document := filepath.Join(rootOnDisk, "note.md")
	if err := os.WriteFile(document, []byte("# first\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	openedBy := filepath.Join(base, koreanComposed)
	service := NewService()
	snapshot, err := service.Open(openedBy)
	if err != nil {
		t.Fatalf("opening the root by the other spelling was refused: %v", err)
	}
	if len(snapshot.Tree) != 1 {
		t.Fatalf("expected the one document, got %#v", snapshot.Tree)
	}
	fromTree := snapshot.Tree[0].Path
	doc, readErr := service.Read(fromTree)
	if readErr != nil {
		t.Fatalf("reading through the tree's own path was refused: %v", readErr)
	}
	if _, saveErr := service.Save(fromTree, "# edited\n", doc.Version, doc.Identity); saveErr != nil {
		t.Fatalf("saving through the tree's own path was refused: %v", saveErr)
	}
	after, err := os.ReadFile(document)
	if err != nil || string(after) != "# edited\n" {
		t.Fatalf("the edit did not land on the file the folder actually holds: %v %q", err, string(after))
	}
}
