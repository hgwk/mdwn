package main

import (
	"MDWN/internal/diskwatch"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// watchWorkspace points the watch at the folder that has just become active,
// replacing the one on the folder before it. The caller holds workspaceMu.
//
// A folder that cannot be watched is not an error to the reader: the frontend
// asks DiskWatchActive and keeps comparing on its timer, as it always has.
func (a *App) watchWorkspace(root string) {
	if a.watcher != nil {
		a.watcher.Close()
		a.watcher = nil
	}
	watcher, err := diskwatch.Watch(root, a.emitDiskChange)
	if err == nil {
		a.watcher = watcher
	}
}

func (a *App) emitDiskChange() {
	a.launchMu.Lock()
	ctx := a.ctx
	a.launchMu.Unlock()
	if ctx != nil {
		// Something in the open folder changed on disk: the frontend compares
		// what it shows with the disk now rather than on its next timer.
		runtime.EventsEmit(ctx, "mdwn:disk-changed")
	}
}

// DiskWatchActive says whether changes in the open folder are being told as
// they happen. While they are not, the frontend compares on a short timer.
func (a *App) DiskWatchActive() bool {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.watcher != nil
}
