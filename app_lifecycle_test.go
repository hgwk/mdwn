package main

import "testing"

// Finder hands over files selected together one after another, before the
// window has come for the first.
func TestFilesOpenedTogetherAreAllHandedOver(t *testing.T) {
	app := NewApp()
	for _, path := range []string{"/w/a.md", "/w/b.md", "/w/c.md"} {
		app.handleFileOpen(path)
	}
	for _, want := range []string{"/w/a.md", "/w/b.md", "/w/c.md", ""} {
		if got := app.ConsumeLaunchPath(); got != want {
			t.Fatalf("got %q, want %q", got, want)
		}
	}
}
