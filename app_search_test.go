package main

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"

	"MDWN/internal/workspace"
)

func searchedApp(t *testing.T) *App {
	t.Helper()
	root := t.TempDir()
	for index := range 40 {
		if err := os.WriteFile(filepath.Join(root, fmt.Sprintf("%02d.md", index)), []byte("plan\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	app := NewApp()
	if _, err := app.ReopenWorkspace(root); err != nil {
		t.Fatal(err)
	}
	return app
}

func TestASearchStopsForTheNextOne(t *testing.T) {
	app := searchedApp(t)
	app.workspaceMu.Lock()
	first := make(chan workspace.SearchResult)
	go func() {
		result, _ := app.SearchWorkspace("plan", workspace.SearchOptions{})
		first <- result
	}()
	for app.searches.Load() == 0 {
		time.Sleep(time.Millisecond)
	}
	app.searches.Add(1)
	app.workspaceMu.Unlock()

	if result := <-first; result.Complete {
		t.Fatal("a search went on after a later one was asked for")
	}
}

func TestASearchPastItsPatienceSaysItIsNotComplete(t *testing.T) {
	app := searchedApp(t)
	previous := searchPatience
	searchPatience = 0
	defer func() { searchPatience = previous }()

	result, err := app.SearchWorkspace("absent", workspace.SearchOptions{})

	if err != nil || result.Complete || result.Matches == nil {
		t.Fatalf("%#v %v", result, err)
	}
}
