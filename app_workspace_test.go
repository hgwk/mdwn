package main

import (
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func TestActiveWorkspaceCallsAreSerialized(t *testing.T) {
	rootA := t.TempDir()
	rootB := t.TempDir()
	pathA := filepath.Join(rootA, "a.md")
	pathB := filepath.Join(rootB, "b.md")
	if err := os.WriteFile(pathA, []byte("a"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(pathB, []byte("b"), 0o644); err != nil {
		t.Fatal(err)
	}
	app := NewApp()
	if _, err := app.ReopenWorkspace(rootA); err != nil {
		t.Fatal(err)
	}

	start := make(chan struct{})
	var calls sync.WaitGroup
	calls.Add(3)
	go func() {
		defer calls.Done()
		<-start
		for index := 0; index < 100; index++ {
			_, _ = app.ReopenWorkspace([]string{rootA, rootB}[index%2])
		}
	}()
	go func() {
		defer calls.Done()
		<-start
		for index := 0; index < 200; index++ {
			_, _ = app.ReadDocument([]string{pathA, pathB}[index%2])
		}
	}()
	go func() {
		defer calls.Done()
		<-start
		for index := 0; index < 200; index++ {
			_ = app.TrashSupport()
		}
	}()
	close(start)
	calls.Wait()

	if _, err := app.ReopenWorkspace(rootA); err != nil {
		t.Fatal(err)
	}
	if _, err := app.ReadDocument(pathA); err != nil {
		t.Fatal(err)
	}
}
