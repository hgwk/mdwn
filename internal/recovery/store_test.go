package recovery

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func edit(path, content string) Edit {
	return Edit{Path: path, Workspace: filepath.Dir(path), Content: content, Version: "v1", Identity: "id"}
}

func keep(t *testing.T, store *Store, id string, kept Edit) string {
	t.Helper()
	id, err := store.Keep(id, kept)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func list(t *testing.T, store *Store) Listing {
	t.Helper()
	listing, err := store.List()
	if err != nil {
		t.Fatal(err)
	}
	return listing
}

func TestAKeptEditComesBackAfterARestart(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "MDWN", "Recovery")
	kept := edit("/w/노트.md", "첫 줄\r\n\n{\"not\": \"a header\"}\n끝 \U0001F600")
	id := keep(t, NewStore(dir), "", kept)

	listing := list(t, NewStore(dir))
	if len(listing.Copies) != 1 || listing.Damaged != 0 {
		t.Fatalf("listing = %+v", listing)
	}
	got := listing.Copies[0]
	if got.ID != id || got.Edit != kept || got.SavedAt == 0 {
		t.Fatalf("copy = %+v, want %+v", got, kept)
	}
}

func TestNothingIsMadeOnDiskUntilAnEditIsKept(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "Recovery")
	if listing := list(t, NewStore(dir)); len(listing.Copies) != 0 {
		t.Fatalf("listing = %+v", listing)
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Fatalf("the folder was made for nothing: %v", err)
	}
}

func TestOnlyTheUserCanReadACopy(t *testing.T) {
	if os.PathSeparator == '\\' {
		t.Skip("permission bits are not how Windows says this")
	}
	dir := filepath.Join(t.TempDir(), "Recovery")
	// A folder already there with wider permissions is narrowed.
	if err := os.Mkdir(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	keep(t, NewStore(dir), "", edit("/w/a.md", "text"))
	folder, _ := os.Stat(dir)
	if folder.Mode().Perm() != 0o700 {
		t.Fatalf("folder mode = %v", folder.Mode())
	}
	entries, _ := os.ReadDir(dir)
	for _, entry := range entries {
		info, _ := entry.Info()
		if info.Mode().Perm() != 0o600 {
			t.Fatalf("%s mode = %v", entry.Name(), info.Mode())
		}
	}
}

func TestDocumentsOfOneNameInTwoFoldersKeepTheirOwnCopies(t *testing.T) {
	store := NewStore(t.TempDir())
	keep(t, store, "", edit("/a/note.md", "from a"))
	keep(t, store, "", edit("/b/note.md", "from b"))
	byPath := map[string]string{}
	for _, copy := range list(t, store).Copies {
		byPath[copy.Path] = copy.Content
	}
	if byPath["/a/note.md"] != "from a" || byPath["/b/note.md"] != "from b" {
		t.Fatalf("copies = %v", byPath)
	}
}

func TestKeepingAgainReplacesTheCopyAndFollowsARename(t *testing.T) {
	store := NewStore(t.TempDir())
	id := keep(t, store, "", edit("/w/old.md", "one"))
	if again := keep(t, store, id, edit("/w/new.md", "two")); again != id {
		t.Fatalf("id changed from %q to %q", id, again)
	}
	copies := list(t, store).Copies
	if len(copies) != 1 || copies[0].Path != "/w/new.md" || copies[0].Content != "two" {
		t.Fatalf("copies = %+v", copies)
	}
}

func TestAFailedWriteLeavesTheCopyBeforeItAndNothingElse(t *testing.T) {
	dir := t.TempDir()
	store := NewStore(dir)
	id := keep(t, store, "", edit("/w/a.md", "before"))
	store.write = func(file *os.File, data []byte) error {
		_, _ = file.Write(data[:len(data)/2])
		return &os.PathError{Op: "write", Path: file.Name(), Err: os.ErrInvalid}
	}
	_, err := store.Keep(id, edit("/w/a.md", "after"))
	if err == nil {
		t.Fatal("the failure was not told")
	}
	if strings.Contains(err.Error(), dir) {
		t.Fatalf("the refusal shows a path: %v", err)
	}
	copies := list(t, NewStore(dir)).Copies
	if len(copies) != 1 || copies[0].Content != "before" {
		t.Fatalf("copies = %+v", copies)
	}
	if entries, _ := os.ReadDir(dir); len(entries) != 1 {
		t.Fatalf("left behind: %v", entries)
	}
}

func TestADamagedCopyIsSetAsideOnceAndTheOthersStillCome(t *testing.T) {
	dir := t.TempDir()
	store := NewStore(dir)
	cut := keep(t, store, "", edit("/w/cut.md", "a long enough text"))
	keep(t, store, "", edit("/w/whole.md", "whole"))
	path := filepath.Join(dir, cut+extension)
	whole, _ := os.ReadFile(path)
	if err := os.WriteFile(path, whole[:len(whole)-4], 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "0123456789abcdef0123456789abcdef"+extension), nil, 0o600); err != nil {
		t.Fatal(err)
	}

	listing := list(t, NewStore(dir))
	if listing.Damaged != 2 || len(listing.Copies) != 1 || listing.Copies[0].Path != "/w/whole.md" {
		t.Fatalf("listing = %+v", listing)
	}
	// What is left of the text is still the reader's: kept, and told only once.
	if kept, err := os.ReadFile(path + damagedSuffix); err != nil || !strings.Contains(string(kept), "a long enough") {
		t.Fatalf("damaged copy = %q, %v", kept, err)
	}
	if again := list(t, NewStore(dir)); again.Damaged != 0 {
		t.Fatalf("told again: %+v", again)
	}
}

func TestRemovingTakesOnlyThatCopyAndForgivesOneAlreadyGone(t *testing.T) {
	store := NewStore(t.TempDir())
	first := keep(t, store, "", edit("/w/a.md", "a"))
	keep(t, store, "", edit("/w/b.md", "b"))
	for range 2 {
		if err := store.Remove(first); err != nil {
			t.Fatal(err)
		}
	}
	if copies := list(t, store).Copies; len(copies) != 1 || copies[0].Path != "/w/b.md" {
		t.Fatalf("copies = %+v", copies)
	}
}

func TestAnIDCannotNameAFileOutsideTheStore(t *testing.T) {
	root := t.TempDir()
	outside := filepath.Join(root, "document"+extension)
	if err := os.WriteFile(outside, []byte("mine"), 0o600); err != nil {
		t.Fatal(err)
	}
	store := NewStore(filepath.Join(root, "Recovery"))
	keep(t, store, "", edit("/w/a.md", "a"))
	if store.Remove("../document") == nil {
		t.Fatal("removed by a path")
	}
	if _, err := store.Keep("../document", edit("/w/a.md", "a")); err == nil {
		t.Fatal("written by a path")
	}
	if got, _ := os.ReadFile(outside); string(got) != "mine" {
		t.Fatalf("outside = %q", got)
	}
}

func TestQuittingForgetsWhatThisRunKeptButNotAnUnansweredCopy(t *testing.T) {
	dir := t.TempDir()
	keep(t, NewStore(dir), "", edit("/w/earlier.md", "not answered yet"))
	store := NewStore(dir)
	id := keep(t, store, "", edit("/w/now.md", "discarded at quit"))
	store.Finish()
	// A write already on its way when the reader chose Discard.
	if _, err := store.Keep(id, edit("/w/now.md", "late")); err == nil {
		t.Fatal("a copy was kept after quitting")
	}
	copies := list(t, NewStore(dir)).Copies
	if len(copies) != 1 || copies[0].Path != "/w/earlier.md" {
		t.Fatalf("copies = %+v", copies)
	}
}

func TestQuittingLeavesWhatNoDocumentHolds(t *testing.T) {
	dir := t.TempDir()
	store := NewStore(dir)
	typed := edit("/w/note (typed while opening).md", "typed for one that did not open")
	typed.Unopened = true
	keep(t, store, "", typed)
	store.Finish()
	if copies := list(t, NewStore(dir)).Copies; len(copies) != 1 || copies[0].Content != typed.Content {
		t.Fatalf("copies = %+v", copies)
	}
}

func TestTheOriginalIsReadAndNeverWritten(t *testing.T) {
	root := t.TempDir()
	original := filepath.Join(root, "note.md")
	if err := os.WriteFile(original, []byte("on disk"), 0o444); err != nil {
		t.Fatal(err)
	}
	before, _ := os.Stat(original)
	store := NewStore(filepath.Join(root, "Recovery"))
	id := keep(t, store, "", edit(original, "edited"))
	got, err := store.Original(id)
	if err != nil || got.Content != "on disk" || !got.Readable {
		t.Fatalf("original = %+v, %v", got, err)
	}
	if err := store.Remove(id); err != nil {
		t.Fatal(err)
	}
	after, _ := os.Stat(original)
	if !os.SameFile(before, after) || before.ModTime() != after.ModTime() {
		t.Fatal("the original was touched")
	}

	gone := keep(t, store, "", edit(filepath.Join(root, "gone.md"), "edited"))
	if got, err := store.Original(gone); err != nil || got.Readable || !got.Missing {
		t.Fatalf("missing original = %+v, %v", got, err)
	}
	folder := keep(t, store, "", edit(root, "edited"))
	if got, err := store.Original(folder); err != nil || got.Readable || got.Missing {
		t.Fatalf("folder as original = %+v, %v", got, err)
	}
}

func TestACopyThatCannotBeReadStaysAndTheOthersStillCome(t *testing.T) {
	dir := t.TempDir()
	store := NewStore(dir)
	keep(t, store, "", edit("/w/a.md", "one"))
	keep(t, store, "", edit("/w/b.md", "two"))
	// Reading a folder fails for every user, root included.
	stuck := filepath.Join(dir, "0123456789abcdef0123456789abcdef"+extension)
	if err := os.Mkdir(stuck, 0o700); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		listing := list(t, NewStore(dir))
		if len(listing.Copies) != 2 || listing.Unreadable != 1 || listing.Damaged != 0 {
			t.Fatalf("listing = %+v", listing)
		}
	}
	if _, err := os.Stat(stuck); err != nil {
		t.Fatalf("it was moved: %v", err)
	}
}
