package main

import (
	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/menu/keys"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func applicationMenu(app *App) *menu.Menu {
	application := menu.NewMenuFromItems(menu.AppMenu())
	file := application.AddSubmenu("File")
	file.AddText("New Document", keys.CmdOrCtrl("n"), emitCommand(app, "new-document"))
	file.AddText("New Folder", keys.Combo("n", keys.CmdOrCtrlKey, keys.ShiftKey), emitCommand(app, "new-folder"))
	file.AddText("Open Folder…", keys.CmdOrCtrl("o"), emitCommand(app, "open-folder"))
	file.AddSeparator()
	file.AddText("Save", keys.CmdOrCtrl("s"), emitCommand(app, "save"))
	file.AddText("Duplicate Document", keys.Combo("d", keys.CmdOrCtrlKey, keys.ShiftKey), emitCommand(app, "duplicate-document"))
	file.AddSeparator()
	file.AddText("Close Tab", keys.CmdOrCtrl("w"), emitCommand(app, "close-tab"))
	application.Append(menu.EditMenu())
	application.Append(menu.WindowMenu())
	return application
}

func emitCommand(app *App, command string) menu.Callback {
	return func(_ *menu.CallbackData) {
		runtime.EventsEmit(app.ctx, "mdwn:command", command)
	}
}
