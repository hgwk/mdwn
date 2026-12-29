package main

import (
	"slices"

	"MDWN/internal/macshell"

	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Every command the app adds is on a menu, which is where a reader looks for one
// - and the accelerator beside each item is the reference, rather than a list
// kept somewhere else that can drift from it. Delete on a focused tab closes it,
// and Copy Formatted and Paste as Plain Text, which belong in Edit, are the ones
// with no item here.
//
// Settings belongs in the application menu on a Mac and Find in Edit, and Wails
// builds both of those in Objective-C from a role with no way to add to them. So
// they are named on File and View here, and internal/macshell moves them.
//
// The manifest names the menu. It was read off the group number for a moment -
// five and above meant View - which made one number carry two meanings, so a File
// command given the next free group would have quietly landed in View. The group
// now only says where the separators go, within whichever menu the entry names.
func applicationMenu(app *App) *menu.Menu {
	application := menu.NewMenuFromItems(menu.AppMenu())
	submenus := map[string]*menu.Menu{}
	submenus["File"] = application.AddSubmenu("File")
	application.Append(menu.EditMenu())
	submenus["Format"] = application.AddSubmenu("Format")
	submenus["View"] = application.AddSubmenu("View")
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
	application.Append(menu.WindowMenu())
	return application
}

func emitCommand(app *App, command string) menu.Callback {
	return func(_ *menu.CallbackData) {
		runtime.EventsEmit(app.ctx, "mdwn:command", command)
	}
}

// SetAvailableCommands is how the frontend says which commands it would run just
// now, so an item that would do nothing is drawn dimmed instead of ignoring the
// press.
func (a *App) SetAvailableCommands(commands []string) {
	for label, enabled := range menuItemStates(commands) {
		macshell.EnableMenuItem(label, enabled)
	}
}

func menuItemStates(commands []string) map[string]bool {
	states := make(map[string]bool, len(shortcutDefinitions))
	for _, shortcut := range shortcutDefinitions {
		states[shortcut.NativeMenuLabel] = slices.Contains(commands, shortcut.Command)
	}
	return states
}
