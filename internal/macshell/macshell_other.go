//go:build !darwin

// Package macshell finishes the parts of a Mac app that Wails 2 builds in
// Objective-C. Elsewhere there is nothing to finish.
package macshell

func Install(map[string]string) {}

func Language() string { return "en" }

func LanguageChoice() (language string, available bool) { return "", false }

func ChooseLanguage(string) {}

func EnableMenuItem(string, bool) {}

func Quit() bool { return false }

func Stay() {}
