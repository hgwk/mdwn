package main

import (
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"

	"MDWN/internal/workspace"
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

func TestRefreshWorkspaceDoesNotAdoptAReplacement(t *testing.T) {
	parent := t.TempDir()
	root := filepath.Join(parent, "notes")
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	app := NewApp()
	if _, err := app.ReopenWorkspace(root); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(root, filepath.Join(parent, "notes-original")); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}

	if _, err := app.RefreshWorkspace(); !errors.Is(err, workspace.ErrWorkspaceReplaced) {
		t.Fatalf("refresh adopted a replacement workspace: %v", err)
	}
}

func TestActivateOpenedFileIsTransactional(t *testing.T) {
	activeRoot := t.TempDir()
	activePath := filepath.Join(activeRoot, "active.md")
	if err := os.WriteFile(activePath, []byte("active"), 0o644); err != nil {
		t.Fatal(err)
	}
	targetParent := t.TempDir()
	targetRoot := filepath.Join(targetParent, "target")
	if err := os.Mkdir(targetRoot, 0o755); err != nil {
		t.Fatal(err)
	}
	targetPath := filepath.Join(targetRoot, "target.md")
	if err := os.WriteFile(targetPath, []byte("target"), 0o644); err != nil {
		t.Fatal(err)
	}
	app := NewApp()
	if _, err := app.ReopenWorkspace(activeRoot); err != nil {
		t.Fatal(err)
	}
	inspected, err := app.OpenFile(targetPath)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Rename(targetPath, filepath.Join(targetRoot, "original.md")); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(targetPath, []byte("replacement"), 0o644); err != nil {
		t.Fatal(err)
	}

	_, err = app.ActivateOpenedFile(targetPath, inspected.WorkspaceIdentity, inspected.DocumentIdentity)
	if !errors.Is(err, workspace.ErrOpenedFileChanged) {
		t.Fatalf("replacement Finder file was activated: %v", err)
	}
	if _, err = app.ReadDocument(activePath); err != nil {
		t.Fatalf("failed activation replaced the active backend: %v", err)
	}
}

func TestActivateOpenedWorkspaceIsTransactional(t *testing.T) {
	activeRoot := t.TempDir()
	activePath := filepath.Join(activeRoot, "active.md")
	if err := os.WriteFile(activePath, []byte("active"), 0o644); err != nil {
		t.Fatal(err)
	}
	targetParent := t.TempDir()
	targetRoot := filepath.Join(targetParent, "notes")
	if err := os.Mkdir(targetRoot, 0o755); err != nil {
		t.Fatal(err)
	}
	selected, err := workspace.NewService().InspectWorkspace(targetRoot)
	if err != nil {
		t.Fatal(err)
	}
	app := NewApp()
	if _, err = app.ReopenWorkspace(activeRoot); err != nil {
		t.Fatal(err)
	}
	if err = os.Rename(targetRoot, filepath.Join(targetParent, "notes-original")); err != nil {
		t.Fatal(err)
	}
	if err = os.Mkdir(targetRoot, 0o755); err != nil {
		t.Fatal(err)
	}

	_, err = app.ActivateOpenedWorkspace(targetRoot, selected.WorkspaceIdentity)
	if !errors.Is(err, workspace.ErrOpenedWorkspaceChanged) {
		t.Fatalf("replacement selected workspace was activated: %v", err)
	}
	if _, err = app.ReadDocument(activePath); err != nil {
		t.Fatalf("failed folder activation replaced the active backend: %v", err)
	}
}

func TestActivateOpenedWorkspaceRescansTheSameIdentity(t *testing.T) {
	targetRoot := t.TempDir()
	selected, err := workspace.NewService().InspectWorkspace(targetRoot)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(targetRoot, "added.md")
	if err = os.WriteFile(path, []byte("added"), 0o644); err != nil {
		t.Fatal(err)
	}
	app := NewApp()

	opened, err := app.ActivateOpenedWorkspace(targetRoot, selected.WorkspaceIdentity)
	if err != nil {
		t.Fatalf("same selected workspace identity was rejected: %v", err)
	}
	if len(opened.Workspace.Tree) != 1 || opened.Workspace.Tree[0].Path != path {
		t.Fatalf("activation did not return a current scan: %#v", opened.Workspace)
	}
	if _, err = app.ReadDocument(path); err != nil {
		t.Fatalf("activated backend cannot read its document: %v", err)
	}
}
