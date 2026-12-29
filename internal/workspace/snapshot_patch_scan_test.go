package workspace

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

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
