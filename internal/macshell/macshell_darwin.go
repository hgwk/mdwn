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

import (
	"encoding/json"
	"unsafe"
)

// Install is called before wails.Run. The work happens when the application is
// about to finish launching: Wails has made its window and menus by then, and
// nothing has been drawn. The menus are given these words for their English ones.
func Install(menuWords map[string]string) {
	words, _ := json.Marshal(menuWords)
	cWords := C.CString(string(words))
	defer C.free(unsafe.Pointer(cWords))
	C.mdwnSetMenuWords(cWords)
	C.mdwnInstallShell()
}

// Language is the one of the app's languages the system opened it in.
func Language() string { return taken(C.mdwnLanguage()) }

// LanguageChoice is what was chosen for this app alone, or "", and whether the
// system keeps such a choice.
func LanguageChoice() (language string, available bool) { return taken(C.mdwnChosenLanguage()), true }

// ChooseLanguage has the app open in a language from the next time on, and in
// the system's with "".
func ChooseLanguage(language string) {
	cLanguage := C.CString(language)
	defer C.free(unsafe.Pointer(cLanguage))
	C.mdwnChooseLanguage(cLanguage)
}

func taken(text *C.char) string {
	defer C.free(unsafe.Pointer(text))
	return C.GoString(text)
}

// EnableMenuItem dims the menu item with this English title, or stops dimming it.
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
