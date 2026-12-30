package main

import (
	"context"
	"fmt"
	"path/filepath"
	"sync"
	"sync/atomic"

	"MDWN/internal/control"
	"MDWN/internal/diskwatch"
	"MDWN/internal/macshell"
	"MDWN/internal/printing"
	"MDWN/internal/recovery"
	"MDWN/internal/versions"
	"MDWN/internal/workspace"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type App struct {
	ctx         context.Context
	workspace   *workspace.Service
	workspaceMu sync.Mutex
	changes     changesMade
	watcher     *diskwatch.Watcher
	launchMu    sync.Mutex
	launchPaths []string
	recovery    *recovery.Store
	versions    *versions.Keeper
	quitMu      sync.Mutex
	allowQuit   bool
	commands    *control.Desk
	// compared holds what the last diff named, by the path the window was given.
	compared map[string]string
	// searches counts the searches asked for: only the latest goes on.
	searches atomic.Int64
}

func NewApp() *App {
	app := &App{workspace: workspace.NewService(), recovery: recovery.NewStore(recovery.DefaultFolder())}
	app.commands = control.NewDesk(app.emitCommand)
	return app
}

func (a *App) startup(ctx context.Context) {
	a.launchMu.Lock()
	a.ctx = ctx
	hasLaunchPath := len(a.launchPaths) > 0
	a.launchMu.Unlock()
	a.listenForCommands()
	if hasLaunchPath {
		runtime.EventsEmit(ctx, "mdwn:file-open")
	}
}

func (a *App) OpenWorkspace() (workspace.OpenedWorkspace, error) {
	path, err := runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title: words(macshell.Language()).say("Open Markdown Folder"),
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
	defer a.changes.entry()
	snapshot, err := a.workspace.Open(path)
	if err == nil {
		a.watchWorkspace(snapshot.Path)
	}
	return snapshot, err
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
	candidate.ContinueFrom(a.workspace, &opened.Workspace)
	a.workspace = candidate
	a.changes.entry()
	a.watchWorkspace(opened.Workspace.Path)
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
	candidate.ContinueFrom(a.workspace, &opened.Workspace)
	a.workspace = candidate
	a.changes.entry()
	a.watchWorkspace(opened.Workspace.Path)
	return opened, nil
}

func (a *App) SaveDocument(
	path, content, expectedVersion, expectedIdentity string,
) (workspace.Document, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	defer a.changes.save(path)
	if a.watcher != nil {
		// Said before writing, so the event cannot arrive ahead of it.
		written := a.watcher.ExpectWrite(path)
		defer func() { written(a.workspace.LastSaved()) }()
	}
	return a.workspace.Save(path, content, expectedVersion, expectedIdentity)
}

// PrintDocument opens the system's print dialog over the window, for the copy of
// the document the frontend has drawn for paper. It returns once the dialog has
// closed, printed or not, which is when that copy can go.
func (a *App) PrintDocument(title string) error {
	return printing.Print(title)
}

func (a *App) CreateDocument(parent, name string) (workspace.DocumentMutationResult, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	defer a.changes.entry()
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
	defer a.changes.entry()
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
	defer a.changes.entry()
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
	defer a.changes.entry()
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

// SetFolderIcon draws a character from the system palette into the folder's
// custom icon rather than making the reader hunt for an image file on disk.
func (a *App) SetFolderIcon(path, icon, expectedIdentity string) (workspace.EntryMutationResult, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.SetFolderEmojiIcon(path, icon, expectedIdentity)
}

func (a *App) ResetFinderIcon(path, expectedIdentity string) (workspace.EntryMutationResult, error) {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.ResetFinderIcon(path, expectedIdentity)
}
