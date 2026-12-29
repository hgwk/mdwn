//go:build !darwin

// Package macshell finishes the parts of a Mac app that Wails 2 builds in
// Objective-C. Elsewhere there is nothing to finish.
package macshell

func Install() {}

func EnableMenuItem(string, bool) {}

func Quit() bool { return false }

func Stay() {}
