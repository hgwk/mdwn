package main

import "testing"

func TestTheOpenFolderIsWatchedAndTheOneBeforeItIsLetGo(t *testing.T) {
	app := NewApp()
	if app.DiskWatchActive() {
		t.Fatal("a watch was running before any folder was open")
	}

	if _, err := app.ReopenWorkspace(t.TempDir()); err != nil {
		t.Fatal(err)
	}
	first := app.watcher
	if !app.DiskWatchActive() || first == nil {
		t.Fatal("the folder opened is not watched")
	}

	if _, err := app.ReopenWorkspace(t.TempDir()); err != nil {
		t.Fatal(err)
	}
	if !app.DiskWatchActive() || app.watcher == first {
		t.Fatal("opening another folder did not move the watch to it")
	}
	app.watcher.Close()
}

// A folder that fails to open leaves the watch on the folder still open, which
// is the one the reader is still looking at.
func TestAFolderThatFailsToOpenKeepsTheWatchWhereItWas(t *testing.T) {
	app := NewApp()
	if _, err := app.ReopenWorkspace(t.TempDir()); err != nil {
		t.Fatal(err)
	}
	before := app.watcher

	if _, err := app.ReopenWorkspace(t.TempDir() + "/gone"); err == nil {
		t.Fatal("a missing folder opened")
	}

	if app.watcher != before {
		t.Fatal("a failed open moved the watch")
	}
	app.watcher.Close()
}
