package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestCreateFolderFallbackSnapshotReflectsAppliedChange(t *testing.T) {
	root := filepath.Join(string(filepath.Separator), "notes")
	parent := filepath.Join(root, "drafts")
	before := Snapshot{Name: "notes", Path: root, Tree: []Entry{{
		Name: "drafts", Path: parent, Relative: "drafts", IsDir: true,
	}}}
	path := filepath.Join(parent, "new")
	result := finishCreatedFolder(before, parent, path, "new", func() (Snapshot, error) {
		return Snapshot{}, errors.New("refresh unavailable")
	}, "folder-id")
	if !result.Applied || result.Warning == "" || result.Path != path || result.Identity != "folder-id" {
		t.Fatalf("missing applied outcome: %#v", result)
	}
	children := result.Workspace.Tree[0].Children
	if len(children) != 1 || children[0].Path != path || children[0].Identity != "folder-id" ||
		children[0].Relative != filepath.Join("drafts", "new") {
		t.Fatalf("fallback snapshot omitted created folder: %#v", result.Workspace)
	}
}

func TestMutationBaselineUsesCachedSnapshotInsteadOfASecondScan(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "appeared.md")
	if err := os.WriteFile(path, []byte("new\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	before, err := service.snapshotBeforeMutation()
	if err != nil {
		t.Fatal(err)
	}
	if len(before.Tree) != 0 {
		t.Fatalf("mutation baseline unexpectedly rescanned: %#v", before.Tree)
	}
	after, err := service.snapshot()
	if err != nil {
		t.Fatal(err)
	}
	if len(after.Tree) != 1 || after.Tree[0].Path != path {
		t.Fatalf("post-mutation refresh did not scan once: %#v", after.Tree)
	}
}

func TestAppliedFallbackBecomesNextMutationBaseline(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	before, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "created.md")
	result := service.finishCreatedDocument(before, documentFrom(path, nil), func() (Snapshot, error) {
		return Snapshot{}, errors.New("refresh unavailable")
	})
	if !result.Applied {
		t.Fatal("fallback outcome was not applied")
	}
	next, err := service.snapshotBeforeMutation()
	if err != nil {
		t.Fatal(err)
	}
	if len(next.Tree) != 1 || next.Tree[0].Path != path {
		t.Fatalf("fallback cache lost applied document: %#v", next)
	}
}

func TestRenameFallbackSnapshotMovesAndRemapsSubtree(t *testing.T) {
	root := filepath.Join(string(filepath.Separator), "notes")
	source := filepath.Join(root, "drafts")
	target := filepath.Join(root, "archive")
	before := Snapshot{Name: "notes", Path: root, Tree: []Entry{
		{Name: "archive", Path: target, Relative: "archive", IsDir: true},
		{
			Name: "drafts", Path: source, Relative: "drafts", IsDir: true,
			Children: []Entry{{
				Name: "note.md", Path: filepath.Join(source, "note.md"),
				Relative: filepath.Join("drafts", "note.md"),
			}},
		},
	}}
	destination := filepath.Join(target, "renamed")
	result := finishRenamedEntry(before, source, destination, true, func() (Snapshot, error) {
		return Snapshot{}, errors.New("refresh unavailable")
	})
	if !result.Applied || result.Warning == "" || result.NewPath != destination {
		t.Fatalf("missing applied rename outcome: %#v", result)
	}
	if len(result.Workspace.Tree) != 1 || len(result.Workspace.Tree[0].Children) != 1 {
		t.Fatalf("fallback snapshot did not relocate subtree: %#v", result.Workspace)
	}
	moved := result.Workspace.Tree[0].Children[0]
	if moved.Name != "renamed" || moved.Path != destination ||
		moved.Children[0].Path != filepath.Join(destination, "note.md") ||
		!strings.HasSuffix(moved.Children[0].Relative, filepath.Join("renamed", "note.md")) {
		t.Fatalf("fallback subtree paths are stale: %#v", moved)
	}
}

func TestSuccessfulRefreshWinsOverFallbackPatch(t *testing.T) {
	refreshed := Snapshot{Name: "fresh", Path: "/fresh"}
	result := finishRenamedEntry(Snapshot{}, "/old", "/new", false, func() (Snapshot, error) {
		return refreshed, nil
	})
	if result.Workspace.Name != refreshed.Name || result.Workspace.Path != refreshed.Path ||
		result.Warning != "" || !result.Applied {
		t.Fatalf("successful refresh was not returned: %#v", result)
	}
}

func TestMutationWarningNeverLeaksAnUnknownFilesystemPath(t *testing.T) {
	root := filepath.Join(string(filepath.Separator), "private", "reader", "notes")
	result := finishCreatedFolder(
		Snapshot{Path: root}, root, filepath.Join(root, "new"), "new",
		func() (Snapshot, error) { return Snapshot{}, errors.New("failed at " + root) },
	)
	if strings.Contains(result.Warning, root) || !strings.Contains(result.Warning, "temporarily unavailable") {
		t.Fatalf("unsafe mutation warning: %q", result.Warning)
	}
}

func TestDocumentAndTrashFallbackSnapshotsReflectDiskMutation(t *testing.T) {
	root := filepath.Join(string(filepath.Separator), "notes")
	oldPath := filepath.Join(root, "old.md")
	newPath := filepath.Join(root, "new.md")
	before := Snapshot{Name: "notes", Path: root, Tree: []Entry{{
		Name: "old.md", Path: oldPath, Relative: "old.md",
	}}}
	fail := func() (Snapshot, error) { return Snapshot{}, errors.New("refresh unavailable") }
	created := finishCreatedDocument(before, documentFrom(newPath, nil), fail)
	if !created.Applied || len(created.Workspace.Tree) != 2 || created.Workspace.Tree[0].Path != newPath {
		t.Fatalf("created document missing from fallback: %#v", created)
	}
	trashed := finishTrashedEntry(created.Workspace, oldPath, false, fail)
	if !trashed.Applied || len(trashed.Workspace.Tree) != 1 || trashed.Workspace.Tree[0].Path != newPath {
		t.Fatalf("trashed entry remained in fallback: %#v", trashed)
	}
}

func TestFinderLabelFallbackPatchesTheVisibleEntry(t *testing.T) {
	root := filepath.Join(string(filepath.Separator), "notes")
	path := filepath.Join(root, "note.md")
	before := Snapshot{Name: "notes", Path: root, Tree: []Entry{{
		Name: "note.md", Path: path, Relative: "note.md", Label: 1,
	}}}
	label := 6
	result := finishFinderMutation(before, path, &label, func() (Snapshot, error) {
		return Snapshot{}, errors.New("refresh unavailable")
	})
	if !result.Applied || result.Warning == "" || result.Workspace.Tree[0].Label != label {
		t.Fatalf("Finder label fallback is stale: %#v", result)
	}
}

// The patched snapshot is what a reader sees when the rescan after a mutation
// fails, so it is standing in for the truth. Every case beside this one builds a
// snapshot by hand and checks a field of it; none says the thing that matters,
// which is that the stand-in and the truth agree. A rename is the one worth
// asking about, because it rewrites the path of every entry underneath it and
// the app opens documents by those paths.
func TestRenamePatchAgreesWithARealScan(t *testing.T) {
	root := resolvedTempDir(t)
	deep := filepath.Join(root, "notes", "inner", "deeper")
	if err := os.MkdirAll(deep, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, at := range []string{
		filepath.Join(root, "top.md"),
		filepath.Join(root, "notes", "one.md"),
		filepath.Join(root, "notes", "inner", "two.md"),
		filepath.Join(deep, "three.md"),
	} {
		if err := os.WriteFile(at, []byte("# n\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	service := NewService()
	before, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}

	from := filepath.Join(root, "notes")
	to := filepath.Join(root, "renamed")
	if err := os.Rename(from, to); err != nil {
		t.Fatal(err)
	}

	patched, moved := moveSnapshotEntry(before, from, to)
	if !moved {
		t.Fatal("the patch did not find the folder it was told to move")
	}
	truth, err := service.snapshot()
	if err != nil {
		t.Fatal(err)
	}

	if !reflect.DeepEqual(patched.Tree, truth.Tree) {
		t.Fatalf("the stand-in and the truth disagree\n patched: %s\n truth:   %s",
			describe(patched.Tree), describe(truth.Tree))
	}
}

func describe(entries []Entry) string {
	out := ""
	for _, e := range entries {
		out += e.Relative + "|"
		if len(e.Children) > 0 {
			out += "(" + describe(e.Children) + ")"
		}
	}
	return out
}

// The same question for a move into a different folder, which is a different
// path through the patch: the entry is lifted out of one parent's children and
// put into another's, where it has to land in the order the scan would have put
// it. The names here are chosen so it belongs between two existing siblings
// rather than at either end.
func TestMoveToAnotherFolderPatchAgreesWithARealScan(t *testing.T) {
	root := resolvedTempDir(t)
	from := filepath.Join(root, "inbox")
	into := filepath.Join(root, "archive")
	sub := filepath.Join(from, "bundle", "deeper")
	if err := os.MkdirAll(sub, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(into, 0o755); err != nil {
		t.Fatal(err)
	}
	// Names chosen so the moved entry has to land between existing siblings.
	for _, at := range []string{
		filepath.Join(into, "aaa.md"),
		filepath.Join(into, "zzz.md"),
		filepath.Join(from, "bundle", "note.md"),
		filepath.Join(sub, "deep.md"),
	} {
		if err := os.WriteFile(at, []byte("# n\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	service := NewService()
	before, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}

	source := filepath.Join(from, "bundle")
	destination := filepath.Join(into, "bundle")
	if err := os.Rename(source, destination); err != nil {
		t.Fatal(err)
	}

	patched, moved := moveSnapshotEntry(before, source, destination)
	if !moved {
		t.Fatal("the patch did not find the folder it was told to move")
	}
	truth, err := service.snapshot()
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(patched.Tree, truth.Tree) {
		t.Fatalf("stand-in and truth disagree\n patched: %s\n truth:   %s",
			describe(patched.Tree), describe(truth.Tree))
	}
}

// And for a folder going to Trash, which is the last of the three shapes: the
// entry and everything under it leave the tree, and the siblings it stood
// between have to close up without losing one of their own.
func TestTrashPatchAgreesWithARealScan(t *testing.T) {
	root := resolvedTempDir(t)
	doomed := filepath.Join(root, "outbox", "bundle")
	keep := filepath.Join(root, "outbox", "kept")
	for _, d := range []string{filepath.Join(doomed, "deeper"), keep} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	for _, at := range []string{
		filepath.Join(root, "top.md"),
		filepath.Join(root, "outbox", "beside.md"),
		filepath.Join(keep, "safe.md"),
		filepath.Join(doomed, "note.md"),
		filepath.Join(doomed, "deeper", "deep.md"),
	} {
		if err := os.WriteFile(at, []byte("# n\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	service := NewService()
	before, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}

	if err := os.RemoveAll(doomed); err != nil {
		t.Fatal(err)
	}

	patched, removed := removeSnapshotEntry(before, doomed)
	if !removed {
		t.Fatal("the patch did not find the folder it was told to remove")
	}
	truth, err := service.snapshot()
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(patched.Tree, truth.Tree) {
		t.Fatalf("stand-in and truth disagree\n patched: %s\n truth:   %s",
			describe(patched.Tree), describe(truth.Tree))
	}
}
