//go:build darwin

// Package macshell finishes the parts of a Mac app that Wails 2 builds in
// Objective-C and gives no way to change from Go: where the window was, the
// standard menus, and what the system is told when it asks the app to quit.
package macshell

/*
#cgo CFLAGS: -x objective-c -fobjc-arc
#cgo LDFLAGS: -framework Cocoa
#include <stdlib.h>
#include "macshell_darwin.h"
*/
import "C"

import "unsafe"

// Install is called before wails.Run. The work happens when the application is
// about to finish launching: Wails has made its window and menus by then, and
// nothing has been drawn.
func Install() {
	C.mdwnInstallShell()
}

// EnableMenuItem dims the menu item with this title, or stops dimming it.
func EnableMenuItem(title string, enabled bool) {
	cTitle := C.CString(title)
	defer C.free(unsafe.Pointer(cTitle))
	C.mdwnEnableMenuItem(cTitle, C.bool(enabled))
}

// Quit ends the app, and answers the system if it was what asked. It says
// whether it could: elsewhere Wails does it.
func Quit() bool {
	C.mdwnQuit()
	return true
}

// Stay tells the system, if it asked the app to quit, that it does not.
func Stay() { C.mdwnStay() }
