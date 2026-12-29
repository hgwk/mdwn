package versions

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func write(t *testing.T, path, content string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestVersionsFollowADocumentThatIsReplacedAndRenamed(t *testing.T) {
	folder := t.TempDir()
	path := filepath.Join(folder, "노트 a.md")
	write(t, path, "now")
	written := time.Unix(1_700_000_000, 0) // long before it is kept, and not removed for it
	keeper := NewKeeper()
	if err := keeper.Keep(path, []byte("첫 글\r\n"), written); err != nil {
		t.Fatal(err)
	}
	next := filepath.Join(folder, "next")
	write(t, next, "later")
	moved := filepath.Join(folder, "b.md")
	if err := os.Rename(path, moved); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		all, _ := list(moved)
		for _, version := range all {
			_ = remove(moved, version.ID)
		}
	})
	all, err := List(moved)
	if err != nil || len(all) != 1 || all[0].ModifiedAt != written.UnixMilli() || all[0].kept.IsZero() {
		t.Fatalf("%+v, %v", all, err)
	}
	if text, err := Read(moved, all[0].ID, 100); err != nil || text != "첫 글\r\n" {
		t.Fatalf("%q, %v", text, err)
	}
	if _, err := Read(moved, all[0].ID, 3); err == nil {
		t.Fatal("read one larger than the limit")
	}
	if _, err := Read(moved, "../../etc/hosts", 100); err == nil {
		t.Fatal("read what is no version")
	}
}

func TestADocumentWithNoneHasAnEmptyList(t *testing.T) {
	path := filepath.Join(t.TempDir(), "a.md")
	write(t, path, "now")
	if all, err := List(path); err != nil || all == nil || len(all) != 0 {
		t.Fatalf("%v, %v", all, err)
	}
}
