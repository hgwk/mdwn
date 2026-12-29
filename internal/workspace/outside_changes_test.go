package workspace

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func outsideNow(t *testing.T, service *Service) []string {
	t.Helper()
	snapshot, err := service.Refresh()
	if err != nil {
		t.Fatal(err)
	}
	return outsideIn(snapshot.Tree)
}

func outsideIn(entries []Entry) []string {
	found := []string{}
	for _, entry := range entries {
		if entry.Outside != "" {
			found = append(found, entry.Relative)
		}
		found = append(found, outsideIn(entry.Children)...)
	}
	slices.Sort(found)
	return found
}

func wantOutside(t *testing.T, service *Service, want ...string) {
	t.Helper()
	if got := outsideNow(t, service); !slices.Equal(got, want) {
		t.Fatalf("changed outside = %q, want %q", got, want)
	}
}

func TestAnotherProgramsWritesAreMarkedAndNothingElse(t *testing.T) {
	root := resolvedTempDir(t)
	for _, name := range []string{"same.md", "written.md", "replaced.md", filepath.Join("folder", "deep.md")} {
		mustWrite(t, filepath.Join(root, name), "before")
	}
	service := NewService()
	opened, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	if marked := outsideIn(opened.Tree); len(marked) != 0 {
		t.Fatalf("opening the folder marked %q", marked)
	}
	wantOutside(t, service)

	mustWrite(t, filepath.Join(root, "written.md"), "after!")
	mustWrite(t, filepath.Join(root, "folder", "deep.md"), "after!")
	mustWrite(t, filepath.Join(root, "new.md"), "new")
	mustWrite(t, filepath.Join(root, "other.md"), "after!")
	if err = os.Rename(filepath.Join(root, "other.md"), filepath.Join(root, "replaced.md")); err != nil {
		t.Fatal(err)
	}
	want := []string{filepath.Join("folder", "deep.md"), "new.md", "replaced.md", "written.md"}
	wantOutside(t, service, want...)
	wantOutside(t, service, want...)
}

func TestEachOutsideChangeIsToldApart(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "a.md")
	mustWrite(t, path, "one")
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	mustWrite(t, path, "two!")
	first, err := service.Refresh()
	if err != nil {
		t.Fatal(err)
	}
	mustWrite(t, path, "three")
	second, err := service.Refresh()
	if err != nil {
		t.Fatal(err)
	}
	if first.Tree[0].Outside == "" || first.Tree[0].Outside == second.Tree[0].Outside {
		t.Fatalf("%q then %q", first.Tree[0].Outside, second.Tree[0].Outside)
	}
}

func TestMDWNsOwnWritesAreNotMarked(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "a.md")
	mustWrite(t, path, "one")
	mustWrite(t, filepath.Join(root, "folder", "b.md"), "b")
	service := NewService()
	opened, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = service.Save(path, "one, saved", document.Version, document.Identity); err != nil {
		t.Fatal(err)
	}
	created, err := service.Create(root, "created")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = service.Duplicate(created.Document.Path, created.Identity); err != nil {
		t.Fatal(err)
	}
	folder := opened.Tree[slices.IndexFunc(opened.Tree, func(entry Entry) bool { return entry.IsDir })]
	if _, err = service.Rename(folder.Path, "renamed", folder.Identity); err != nil {
		t.Fatal(err)
	}
	wantOutside(t, service)

	// Saved over by another program afterwards, it is that program's again.
	mustWrite(t, path, "theirs, after")
	wantOutside(t, service, "a.md")
	// And saving it here, having read that, is ours.
	if document, err = service.Read(path); err != nil {
		t.Fatal(err)
	}
	if _, err = service.Save(path, "ours", document.Version, document.Identity); err != nil {
		t.Fatal(err)
	}
	wantOutside(t, service)
}

func TestAMarkMovesWithItsDocumentAndAMoveMakesNone(t *testing.T) {
	root := resolvedTempDir(t)
	mustWrite(t, filepath.Join(root, "changed.md"), "one")
	mustWrite(t, filepath.Join(root, "still.md"), "still")
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	mustWrite(t, filepath.Join(root, "changed.md"), "two!")
	wantOutside(t, service, "changed.md")
	for _, name := range []string{"changed", "still"} {
		if err := os.Rename(filepath.Join(root, name+".md"), filepath.Join(root, name+"-moved.md")); err != nil {
			t.Fatal(err)
		}
	}
	wantOutside(t, service, "changed-moved.md")
}

func TestAFolderComesBackWithItsMarksAndWhatChangedMeanwhile(t *testing.T) {
	root, other := resolvedTempDir(t), resolvedTempDir(t)
	for _, name := range []string{"a.md", "b.md", "still.md"} {
		mustWrite(t, filepath.Join(root, name), "one")
	}
	service := NewService()
	first, err := service.OpenWorkspaceVerified(root, workspaceIdentity(t, root))
	if err != nil || len(outsideIn(first.Workspace.Tree)) != 0 {
		t.Fatalf("%v %q", err, outsideIn(first.Workspace.Tree))
	}
	mustWrite(t, filepath.Join(root, "a.md"), "two!")
	wantOutside(t, service, "a.md")

	// As the app goes to a folder chosen in the picker, by a service of its own.
	elsewhere := NewService()
	away, err := elsewhere.OpenWorkspaceVerified(other, workspaceIdentity(t, other))
	if err != nil {
		t.Fatal(err)
	}
	elsewhere.ContinueFrom(service, &away.Workspace)
	mustWrite(t, filepath.Join(root, "b.md"), "two!")

	back, err := elsewhere.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	if got := outsideIn(back.Tree); !slices.Equal(got, []string{"a.md", "b.md"}) {
		t.Fatalf("came back with %q", got)
	}
}

func TestOnlyTheLastFoldersAreRemembered(t *testing.T) {
	service := NewService()
	roots := make([]string, leftFoldersKept+2)
	for index := range roots {
		roots[index] = resolvedTempDir(t)
		mustWrite(t, filepath.Join(roots[index], "a.md"), "one")
		if _, err := service.Open(roots[index]); err != nil {
			t.Fatal(err)
		}
	}
	for index, want := range map[int]int{0: 0, len(roots) - 2: 1} {
		mustWrite(t, filepath.Join(roots[index], "a.md"), "two!")
		snapshot, err := service.Open(roots[index])
		if err != nil || len(outsideIn(snapshot.Tree)) != want {
			t.Fatalf("folder %d: %v %q", index, err, outsideIn(snapshot.Tree))
		}
	}
	if len(service.left) != leftFoldersKept {
		t.Fatalf("%d folders kept", len(service.left))
	}
}

func workspaceIdentity(t *testing.T, root string) string {
	t.Helper()
	opened, err := NewService().InspectWorkspace(root)
	if err != nil {
		t.Fatal(err)
	}
	return opened.WorkspaceIdentity
}
