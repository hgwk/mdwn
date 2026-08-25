package main

import (
	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Every shortcut the app answers is on a menu, which is where a reader looks for
// one - and the accelerator beside each item is the reference, rather than a list
// kept somewhere else that can drift from it. Settings would belong in the
// application menu on macOS, and Wails builds that menu in Objective-C from a
// role with no way to add to it, so it sits at the end of File where Cmd+, still
// reaches it from anywhere.
//
// Groups below 5 are File; 5 and above are View. A shortcut with no group at all
// would be one the menu bar cannot show, and there are none.
const viewMenuGroup = 5

func applicationMenu(app *App) *menu.Menu {
	application := menu.NewMenuFromItems(menu.AppMenu())
	file := application.AddSubmenu("File")
	view := application.AddSubmenu("View")
	lastGroup := 0
	for _, shortcut := range shortcutDefinitions {
		if shortcut.NativeMenuGroup == 0 {
			continue
		}
		into := file
		if shortcut.NativeMenuGroup >= viewMenuGroup {
			into = view
		}
		if lastGroup > 0 && shortcut.NativeMenuGroup != lastGroup && into == file {
			file.AddSeparator()
		}
		into.AddText(shortcut.NativeMenuLabel, nativeShortcutAccelerator(shortcut), emitCommand(app, shortcut.Command))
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
