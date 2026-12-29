package main

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

// The window asks for a listing whenever the disk changed, which a save of its
// own is, so the two overlap all the time. No listing may take what MDWN wrote
// for another program's.
func TestAListingDuringSavesMarksNoneOfThem(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "a.md")
	if err := os.WriteFile(path, []byte("before"), 0o644); err != nil {
		t.Fatal(err)
	}
	app := NewApp()
	defer func() {
		if app.watcher != nil {
			app.watcher.Close()
		}
	}()
	if _, err := app.ReopenWorkspace(root); err != nil {
		t.Fatal(err)
	}
	failed := make(chan error, 1)
	go func() {
		document, err := app.ReadDocument(path)
		for index := 0; index < 60 && err == nil; index++ {
			document, err = app.SaveDocument(path, fmt.Sprint("text ", index), document.Version, document.Identity)
		}
		failed <- err
	}()
	for listings := 0; ; listings++ {
		snapshot, err := app.RefreshWorkspace()
		if err != nil {
			t.Fatal(err)
		}
		if outside := snapshot.Tree[0].Outside; outside != "" {
			t.Fatalf("listing %d marked MDWN's own save", listings)
		}
		select {
		case err := <-failed:
			if err != nil || listings == 0 {
				t.Fatalf("%v after %d listings", err, listings)
			}
			return
		default:
		}
	}
}
