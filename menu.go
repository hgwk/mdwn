package main

import (
	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func applicationMenu(app *App) *menu.Menu {
	application := menu.NewMenuFromItems(menu.AppMenu())
	file := application.AddSubmenu("File")
	lastGroup := 0
	for _, shortcut := range shortcutDefinitions {
		if shortcut.NativeMenuGroup == 0 {
			continue
		}
		if lastGroup > 0 && shortcut.NativeMenuGroup != lastGroup {
			file.AddSeparator()
		}
		file.AddText(shortcut.NativeMenuLabel, nativeShortcutAccelerator(shortcut), emitCommand(app, shortcut.Command))
		lastGroup = shortcut.NativeMenuGroup
	}
	application.Append(menu.EditMenu())
	application.Append(menu.WindowMenu())
	return application
}

func emitCommand(app *App, command string) menu.Callback {
	return func(_ *menu.CallbackData) {
		runtime.EventsEmit(app.ctx, "mdwn:command", command)
	}
}
