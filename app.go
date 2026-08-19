package main

import (
	"context"
	"errors"
	"sync"

	"MDWN/internal/workspace"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type App struct {
	ctx        context.Context
	workspace  *workspace.Service
	launchMu   sync.Mutex
	launchPath string
}

func NewApp() *App {
	return &App{workspace: workspace.NewService()}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	a.launchMu.Lock()
	hasLaunchPath := a.launchPath != ""
	a.launchMu.Unlock()
	if hasLaunchPath {
		runtime.EventsEmit(a.ctx, "mdwn:file-open")
	}
}

func (a *App) handleFileOpen(path string) {
	a.launchMu.Lock()
	a.launchPath = path
	ready := a.ctx != nil
	a.launchMu.Unlock()
	if ready {
		runtime.EventsEmit(a.ctx, "mdwn:file-open")
	}
}

func (a *App) ConsumeLaunchPath() string {
	a.launchMu.Lock()
	defer a.launchMu.Unlock()
	path := a.launchPath
	a.launchPath = ""
	return path
}

func (a *App) OpenWorkspace() (workspace.Snapshot, error) {
	path, err := runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Open Markdown Folder",
	})
	if err != nil {
		return workspace.Snapshot{}, err
	}
	if path == "" {
		return workspace.Snapshot{}, errors.New("folder selection cancelled")
	}
	return a.workspace.Open(path)
}

func (a *App) ReopenWorkspace(path string) (workspace.Snapshot, error) {
	return a.workspace.Open(path)
}

func (a *App) OpenFile(path string) (workspace.OpenedFile, error) {
	return a.workspace.OpenFile(path)
}

func (a *App) ReadDocument(path string) (workspace.Document, error) {
	return a.workspace.Read(path)
}

func (a *App) SaveDocument(path, content, expectedVersion string) (workspace.Document, error) {
	return a.workspace.Save(path, content, expectedVersion)
}

func (a *App) CreateDocument(parent, name string) (workspace.Document, error) {
	return a.workspace.Create(parent, name)
}

func (a *App) DuplicateDocument(path string) (workspace.Document, error) {
	return a.workspace.Duplicate(path)
}

func (a *App) RenameEntry(path, name string) (workspace.RenameResult, error) {
	return a.workspace.Rename(path, name)
}

func (a *App) CreateFolder(parent, name string) (workspace.Snapshot, error) {
	return a.workspace.CreateFolder(parent, name)
}

func (a *App) MoveEntry(path, targetFolder string) (workspace.RenameResult, error) {
	return a.workspace.Move(path, targetFolder)
}

func (a *App) TrashEntry(path string) (workspace.TrashResult, error) {
	return a.workspace.Trash(path)
}

func (a *App) SetFinderLabel(path string, label int) (workspace.Snapshot, error) {
	return a.workspace.SetFinderLabel(path, label)
}

func (a *App) ChooseFinderIcon(path string) (workspace.Snapshot, error) {
	imagePath, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title:   "Choose Finder Folder Icon",
		Filters: []runtime.FileFilter{{DisplayName: "Images", Pattern: "*.png;*.jpg;*.jpeg;*.tiff;*.icns"}},
	})
	if err != nil {
		return workspace.Snapshot{}, err
	}
	if imagePath == "" {
		return workspace.Snapshot{}, errors.New("icon selection cancelled")
	}
	return a.workspace.SetFinderIcon(path, imagePath)
}

func (a *App) ResetFinderIcon(path string) (workspace.Snapshot, error) {
	return a.workspace.ResetFinderIcon(path)
}
