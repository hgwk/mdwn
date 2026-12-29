//go:build darwin

package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestASaveLeavesWhatItReplacedToBeReadAgain(t *testing.T) {
	folder := t.TempDir()
	path := filepath.Join(folder, "a.md")
	if err := os.WriteFile(path, []byte("before"), 0o644); err != nil {
		t.Fatal(err)
	}
	app := NewApp()
	app.keepVersions()
	if _, err := app.ReopenWorkspace(folder); err != nil {
		t.Fatal(err)
	}
	document, err := app.ReadDocument(path)
	if err != nil {
		t.Fatal(err)
	}
	if document, err = app.SaveDocument(path, "after", document.Version, document.Identity); err != nil {
		t.Fatal(err)
	}
	app.versions.Finish(5 * time.Second)
	all, err := app.PastVersions(path)
	if err != nil || len(all) != 1 {
		t.Fatalf("%v, %v", all, err)
	}
	if text, err := app.PastVersion(path, all[0].ID); err != nil || text != "before" {
		t.Fatalf("%q, %v", text, err)
	}
	// Keeping a version touches the document in no way the next save minds.
	if _, err = app.SaveDocument(path, "again", document.Version, document.Identity); err != nil {
		t.Fatal(err)
	}
	if _, err = app.PastVersions(filepath.Join(folder, "..", "other.md")); err == nil {
		t.Fatal("listed a document outside the folder")
	}
}
