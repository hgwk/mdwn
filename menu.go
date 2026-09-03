package main

import (
	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Every command the app adds is on a menu, which is where a reader looks for one
// - and the accelerator beside each item is the reference, rather than a list
// kept somewhere else that can drift from it. Not every shortcut the app answers
// though, and the settings panel used to claim otherwise: the editor answers
// Cmd+F for find and replace, and Delete on a focused tab closes it, and neither
// is in this manifest, so neither reaches a menu. Wails builds the Edit menu in
// Objective-C from a role, so adding Find to it is not a line of Go. Settings would belong in the
// application menu on macOS, and Wails builds that menu in Objective-C from a
// role with no way to add to it, so it sits at the end of File where Cmd+, still
// reaches it from anywhere.
//
// The manifest names the menu. It was read off the group number for a moment -
// five and above meant View - which made one number carry two meanings, so a File
// command given the next free group would have quietly landed in View. The group
// now only says where the separators go, within whichever menu the entry names.
func applicationMenu(app *App) *menu.Menu {
	application := menu.NewMenuFromItems(menu.AppMenu())
	submenus := map[string]*menu.Menu{}
	for _, title := range []string{"File", "View"} {
		submenus[title] = application.AddSubmenu(title)
	}
	lastGroup := map[string]int{}
	for _, shortcut := range shortcutDefinitions {
		into, known := submenus[shortcut.NativeMenu]
		if !known {
			continue
		}
		if previous, seen := lastGroup[shortcut.NativeMenu]; seen && previous != shortcut.NativeMenuGroup {
			into.AddSeparator()
		}
		into.AddText(shortcut.NativeMenuLabel, nativeShortcutAccelerator(shortcut), emitCommand(app, shortcut.Command))
		lastGroup[shortcut.NativeMenu] = shortcut.NativeMenuGroup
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
