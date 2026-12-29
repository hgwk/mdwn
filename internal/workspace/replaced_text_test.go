package workspace

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestASaveTellsWhatItReplaced(t *testing.T) {
	folder := t.TempDir()
	path := filepath.Join(folder, "a.md")
	written := time.Unix(1_700_000_000, 0)
	if err := os.WriteFile(path, []byte("before"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(path, written, written); err != nil {
		t.Fatal(err)
	}
	var told []string
	first := NewService()
	first.OnReplaced(func(at string, before []byte, modified time.Time, after []byte) {
		if at != path || !modified.Equal(written) {
			t.Errorf("told of %s at %v", at, modified)
		}
		told = append(told, string(before)+" > "+string(after))
	})
	service := NewService()
	opened, err := service.Open(folder)
	if err != nil {
		t.Fatal(err)
	}
	service.ContinueFrom(first, &opened)
	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = service.Save(path, "refused", "another version", document.Identity); err == nil {
		t.Fatal("saved over a change")
	}
	if _, err = service.Save(path, "after", document.Version, document.Identity); err != nil {
		t.Fatal(err)
	}
	if len(told) != 1 || told[0] != "before > after" {
		t.Fatalf("told %q", told)
	}
}
