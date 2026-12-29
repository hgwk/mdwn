package main

import (
	"context"

	"MDWN/internal/macshell"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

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
	a.recovery.Finish()
	if a.versions != nil {
		a.versions.Finish(versionPatience)
	}
	if !macshell.Quit() {
		runtime.Quit(a.ctx)
	}
}

// QuitCancelled is called when the reader, or a save that failed, kept the app
// open: a log out waiting for it is told so rather than left waiting.
func (a *App) QuitCancelled() { macshell.Stay() }

// handleFileOpen is told of files selected together one after another.
func (a *App) handleFileOpen(path string) {
	a.launchMu.Lock()
	a.launchPaths = append(a.launchPaths, path)
	ctx := a.ctx
	a.launchMu.Unlock()
	if ctx != nil {
		// Finder brings the app forward and leaves its window in the Dock.
		runtime.WindowUnminimise(ctx)
		runtime.EventsEmit(ctx, "mdwn:file-open")
	}
}

// ConsumeLaunchPath hands over the next file waiting to be opened, or nothing.
func (a *App) ConsumeLaunchPath() string {
	a.launchMu.Lock()
	defer a.launchMu.Unlock()
	if len(a.launchPaths) == 0 {
		return ""
	}
	path := a.launchPaths[0]
	a.launchPaths = a.launchPaths[1:]
	return path
}
