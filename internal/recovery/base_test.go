package recovery

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// based is an edit with the text it began from, whose checksum is its version.
func based(path, content, base string) Edit {
	kept := edit(path, content)
	kept.Version = checksum([]byte(base))
	kept.Base = &base
	return kept
}

func baseAfterRestart(t *testing.T, dir string) *string {
	t.Helper()
	copies := list(t, NewStore(dir)).Copies
	if len(copies) != 1 {
		t.Fatalf("copies = %+v", copies)
	}
	return copies[0].Base
}

func TestTheTextAnEditBeganFromComesBackWithIt(t *testing.T) {
	for _, base := range []string{"", "첫 줄\r\n둘째\n"} {
		dir := t.TempDir()
		store := NewStore(dir)
		id := keep(t, store, "", based("/w/a.md", "edited", base))
		// Kept again without it, as each write after the first is.
		later := based("/w/a.md", "edited more", base)
		later.Base = nil
		keep(t, store, id, later)
		if got := baseAfterRestart(t, dir); got == nil || *got != base {
			t.Fatalf("base = %v, want %q", got, base)
		}
	}
}

func TestACopyFromBeforeBasesWereKeptIsRead(t *testing.T) {
	dir := t.TempDir()
	content := "the reader's text"
	old := `{"path":"/w/a.md","workspace":"/w","version":"v1","identity":"id","savedAt":5,"checksum":"` +
		checksum([]byte(content)) + "\"}\n" + content
	if err := os.WriteFile(filepath.Join(dir, "0123456789abcdef0123456789abcdef"+extension), []byte(old), 0o600); err != nil {
		t.Fatal(err)
	}
	copies := list(t, NewStore(dir)).Copies
	if len(copies) != 1 || copies[0].Content != content || copies[0].SavedAt != 5 || copies[0].Base != nil {
		t.Fatalf("copies = %+v", copies)
	}
}

func TestATextThatIsNotWhatTheEditBeganFromIsNotGiven(t *testing.T) {
	dir := t.TempDir()
	store := NewStore(dir)
	id := keep(t, store, "", based("/w/a.md", "edited", "began here"))
	if err := os.WriteFile(filepath.Join(dir, id+baseExtension), []byte("began he"), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := baseAfterRestart(t, dir); got != nil {
		t.Fatalf("a text cut short was given: %q", *got)
	}
	// The edit goes on from another version, whose text is not known.
	keep(t, store, id, based("/w/a.md", "edited", "began here"))
	keep(t, store, id, edit("/w/a.md", "edited"))
	if got := baseAfterRestart(t, dir); got != nil {
		t.Fatalf("the text of another version was given: %q", *got)
	}
}

func TestALargeDocumentKeepsItsEditWithoutTheTextItBeganFrom(t *testing.T) {
	dir := t.TempDir()
	store := NewStore(dir)
	id := keep(t, store, "", based("/w/a.md", "edited", strings.Repeat("a", maxBaseBytes)))
	if got := baseAfterRestart(t, dir); got == nil {
		t.Fatal("one of the largest size was not kept")
	}
	keep(t, store, id, based("/w/a.md", "edited", strings.Repeat("a", maxBaseBytes+1)))
	if got := baseAfterRestart(t, dir); got != nil {
		t.Fatal("one over the size was kept")
	}
	if entries, _ := os.ReadDir(dir); len(entries) != 1 {
		t.Fatalf("left behind: %v", entries)
	}
}

func TestTheTextAnEditBeganFromGoesWithItsCopy(t *testing.T) {
	dir := t.TempDir()
	store := NewStore(dir)
	first := keep(t, store, "", based("/w/a.md", "a", "one"))
	keep(t, store, "", based("/w/b.md", "b", "two"))
	if err := store.Remove(first); err != nil {
		t.Fatal(err)
	}
	if entries, _ := os.ReadDir(dir); len(entries) != 2 {
		t.Fatalf("after one was removed: %v", entries)
	}
	store.Finish()
	if entries, _ := os.ReadDir(dir); len(entries) != 0 {
		t.Fatalf("after quitting: %v", entries)
	}
}

func TestATextLeftWithoutItsCopyIsClearedAway(t *testing.T) {
	dir := t.TempDir()
	id := keep(t, NewStore(dir), "", based("/w/a.md", "a", "one"))
	// Removed by an MDWN from before these were kept.
	if err := os.Remove(filepath.Join(dir, id+extension)); err != nil {
		t.Fatal(err)
	}
	left := filepath.Join(dir, id+baseExtension)
	list(t, NewStore(dir))
	if _, err := os.Stat(left); err != nil {
		t.Fatalf("one just written was cleared: %v", err)
	}
	old := time.Now().Add(-2 * abandonedAfter)
	if err := os.Chtimes(left, old, old); err != nil {
		t.Fatal(err)
	}
	list(t, NewStore(dir))
	if _, err := os.Stat(left); !os.IsNotExist(err) {
		t.Fatalf("it is still there: %v", err)
	}
}

func TestAnEditIsKeptWhenTheTextItBeganFromCannotBe(t *testing.T) {
	dir := t.TempDir()
	store := NewStore(dir)
	store.write = func(file *os.File, data []byte) error {
		if string(data) == "began here" {
			return os.ErrInvalid
		}
		return writeAndSync(file, data)
	}
	keep(t, store, "", based("/w/a.md", "edited", "began here"))
	if got := baseAfterRestart(t, dir); got != nil {
		t.Fatalf("base = %q", *got)
	}
}
