package main

import (
	"strings"
	"testing"
)

// The manifest is the one place a shortcut is written down: the frontend reads
// this JSON and the native menu is built from the same bytes, so the two cannot
// drift. What they can both be is wrong in the same way, which is what these
// checks are for.

func TestManifestRefusesTwoCommandsOnOneCombination(t *testing.T) {
	_, err := loadShortcutDefinitions([]byte(`[
		{"command":"save","label":"Save","key":"s","shift":false},
		{"command":"stash","label":"Stash","key":"s","shift":false}
	]`))

	if err == nil {
		t.Fatal("expected a refusal")
	}
	if !strings.Contains(err.Error(), "save") || !strings.Contains(err.Error(), "stash") {
		t.Fatalf("does not name both commands: %v", err)
	}
}

// Shift is part of the combination, so these two are different keys.
func TestManifestAllowsTheSameKeyWithAndWithoutShift(t *testing.T) {
	definitions, err := loadShortcutDefinitions([]byte(`[
		{"command":"new-document","label":"New document","key":"n","shift":false},
		{"command":"new-folder","label":"New folder","key":"n","shift":true}
	]`))

	if err != nil {
		t.Fatal(err)
	}
	if len(definitions) != 2 {
		t.Fatalf("got %d definitions", len(definitions))
	}
}

func TestManifestRefusesARepeatedCommand(t *testing.T) {
	_, err := loadShortcutDefinitions([]byte(`[
		{"command":"save","label":"Save","key":"s","shift":false},
		{"command":"save","label":"Save again","key":"a","shift":false}
	]`))

	if err == nil || !strings.Contains(err.Error(), "save") {
		t.Fatalf("got %v", err)
	}
}

func TestManifestRefusesAnIncompleteCommand(t *testing.T) {
	_, err := loadShortcutDefinitions([]byte(`[{"command":"save","label":"","key":"s"}]`))

	if err == nil {
		t.Fatal("expected a refusal")
	}
}

// A menu item with no label would be an empty row in the File menu.
func TestManifestRefusesAMenuCommandWithoutALabel(t *testing.T) {
	_, err := loadShortcutDefinitions([]byte(`[
		{"command":"save","label":"Save","key":"s","shift":false,"nativeMenuGroup":2}
	]`))

	if err == nil || !strings.Contains(err.Error(), "menu label") {
		t.Fatalf("got %v", err)
	}
}

// And the manifest this app actually ships has to satisfy all of it.
func TestShippedManifestIsWellFormed(t *testing.T) {
	definitions, err := loadShortcutDefinitions(shortcutManifestJSON)
	if err != nil {
		t.Fatal(err)
	}
	if len(definitions) == 0 {
		t.Fatal("no shortcuts")
	}
}
