package main

import (
	"context"
	"fmt"
	"path/filepath"
	"sync"

	"MDWN/internal/workspace"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type App struct {
	ctx         context.Context
	workspace   *workspace.Service
	workspaceMu sync.Mutex
	launchMu    sync.Mutex
	launchPath  string
	quitMu      sync.Mutex
	allowQuit   bool
}

func (a *App) beforeClose(ctx context.Context) bool {
	a.quitMu.Lock()
	allowed := a.allowQuit
	a.quitMu.Unlock()
	if allowed {
		return false
	}
	runtime.EventsEmit(ctx, "mdwn:before-close")
	return true
}

// QuitApplication is called only after the frontend has saved or explicitly
// discarded every dirty buffer. The native close callback then lets this one
// quit request through.
func (a *App) QuitApplication() {
	a.quitMu.Lock()
	a.allowQuit = true
	a.quitMu.Unlock()
	runtime.Quit(a.ctx)
}

func NewApp() *App {
	return &App{workspace: workspace.NewService()}
}

func (a *App) startup(ctx context.Context) {
	a.launchMu.Lock()
	a.ctx = ctx
	hasLaunchPath := a.launchPath != ""
	a.launchMu.Unlock()
	if hasLaunchPath {
		runtime.EventsEmit(ctx, "mdwn:file-open")
	}
}

func (a *App) handleFileOpen(path string) {
	a.launchMu.Lock()
	a.launchPath = path
	ctx := a.ctx
	a.launchMu.Unlock()
	if ctx != nil {
		runtime.EventsEmit(ctx, "mdwn:file-open")
	}
}

func (a *App) ConsumeLaunchPath() string {
	a.launchMu.Lock()
	defer a.launchMu.Unlock()
	path := a.launchPath
	a.launchPath = ""
	return path
}

func (a *App) OpenWorkspace() (workspace.OpenedWorkspace, error) {
	path, err := runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Open Markdown Folder",
	})
	if err != nil {
		return workspace.OpenedWorkspace{}, err
	}
	if path == "" {
		return workspace.OpenedWorkspace{}, fmt.Errorf("folder %w", workspace.ErrSelectionCancelled)
	}
	// Selecting a folder must not mutate the active backend workspace before
	// the frontend has resolved any unsaved-document prompt. Its identity is
	// carried across that prompt so a same-path replacement cannot be adopted.
	return workspace.NewService().InspectWorkspace(path)
}

// ReopenWorkspace is for a remembered path at startup, where no earlier folder
// identity exists to verify. A folder selected in the current process must go
// through ActivateOpenedWorkspace instead.
func (a *App) ReopenWorkspace(path string) (workspace.Snapshot, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.Open(path)
}

// ActivateOpenedWorkspace rescans the selected folder and swaps the active
// service only after its identity still matches the one captured by the picker.
func (a *App) ActivateOpenedWorkspace(
	path, expectedWorkspaceIdentity string,
) (workspace.OpenedWorkspace, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	candidate := workspace.NewService()
	opened, err := candidate.OpenWorkspaceVerified(path, expectedWorkspaceIdentity)
	if err != nil {
		return workspace.OpenedWorkspace{}, err
	}
	a.workspace = candidate
	return opened, nil
}

// RefreshWorkspace rescans the active folder without adopting a different
// directory that may have appeared at the same path.
func (a *App) RefreshWorkspace() (workspace.Snapshot, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.Refresh()
}

func (a *App) OpenFile(path string) (workspace.OpenedFile, error) {
	// Finder can request a file while dirty documents are open. Inspect it with
	// a temporary service; the frontend activates its workspace after consent.
	return workspace.NewService().OpenFile(path)
}

// ReadExternalFile maps a Finder path through the already-active workspace,
// including a real path for a workspace opened through an alias. The captured
// identity prevents a same-name replacement from being opened by mistake.
func (a *App) ReadExternalFile(path, expectedDocumentIdentity string) (workspace.Document, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.ReadExternalFile(path, "", expectedDocumentIdentity)
}

// ActivateOpenedFile validates a previously inspected Finder file against a
// temporary service and swaps the active service only after every check passes.
// A failed validation therefore cannot leave the backend and UI on different
// workspaces.
func (a *App) ActivateOpenedFile(
	path, expectedWorkspaceIdentity, expectedDocumentIdentity string,
) (workspace.OpenedFile, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	candidate := workspace.NewService()
	opened, err := candidate.OpenFile(path)
	if err != nil {
		return workspace.OpenedFile{}, err
	}
	if expectedWorkspaceIdentity == "" || expectedDocumentIdentity == "" ||
		opened.WorkspaceIdentity != expectedWorkspaceIdentity ||
		opened.DocumentIdentity != expectedDocumentIdentity {
		return workspace.OpenedFile{}, fmt.Errorf("%q %w", filepath.Base(path), workspace.ErrOpenedFileChanged)
	}
	a.workspace = candidate
	return opened, nil
}

func (a *App) ReadDocument(path string) (workspace.Document, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.Read(path)
}

func (a *App) SaveDocument(
	path, content, expectedVersion, expectedIdentity string,
) (workspace.Document, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.Save(path, content, expectedVersion, expectedIdentity)
}

func (a *App) CreateDocument(parent, name string) (workspace.DocumentMutationResult, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.Create(parent, name)
}

func (a *App) DuplicateDocument(path, expectedIdentity string) (workspace.DocumentMutationResult, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.Duplicate(path, expectedIdentity)
}

func (a *App) RenameEntry(path, name, expectedIdentity string) (workspace.RenameResult, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.Rename(path, name, expectedIdentity)
}

func (a *App) CreateFolder(parent, name string) (workspace.CreateFolderResult, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.CreateFolder(parent, name)
}

func (a *App) MoveEntry(
	path, targetFolder, expectedIdentity, expectedTargetIdentity string,
) (workspace.RenameResult, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.Move(path, targetFolder, expectedIdentity, expectedTargetIdentity)
}

func (a *App) InspectEntry(path, expectedIdentity string) (string, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.InspectEntry(path, expectedIdentity)
}

func (a *App) TrashEntry(path, expectedIdentity string) (workspace.TrashResult, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.Trash(path, expectedIdentity)
}

func (a *App) TrashSupport() workspace.TrashSupport {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.TrashSupport()
}

func (a *App) SetFinderLabel(
	path string, label int, expectedIdentity string,
) (workspace.EntryMutationResult, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.SetFinderLabel(path, expectedIdentity, label)
}

// ShowCharacterPalette opens the system emoji palette. It types into whatever has
// keyboard focus, so the frontend focuses its field before asking for it.
func (a *App) ShowCharacterPalette() {
	workspace.ShowCharacterPalette()
}

// SetFolderIcon draws a character into the folder's custom icon. The reader picks
// one from a short list rather than hunting for an image file on disk, which is
// what the file dialog below used to ask for.
func (a *App) SetFolderIcon(path, icon, expectedIdentity string) (workspace.EntryMutationResult, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.SetFolderEmojiIcon(path, icon, expectedIdentity)
}

func (a *App) ChooseFinderIcon(path, expectedIdentity string) (workspace.EntryMutationResult, error) {
	imagePath, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title:   "Choose Finder Folder Icon",
		Filters: []runtime.FileFilter{{DisplayName: "Images", Pattern: "*.png;*.jpg;*.jpeg;*.tiff;*.icns"}},
	})
	if err != nil {
		return workspace.EntryMutationResult{}, err
	}
	if imagePath == "" {
		return workspace.EntryMutationResult{}, fmt.Errorf("icon %w", workspace.ErrSelectionCancelled)
	}
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.SetFinderIcon(path, imagePath, expectedIdentity)
}

func (a *App) ResetFinderIcon(path, expectedIdentity string) (workspace.EntryMutationResult, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.ResetFinderIcon(path, expectedIdentity)
}
