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
// The menu the entry names is what puts it on the menu bar. An entry naming one
// that is not built would be dropped without a word - present in the manifest, on
// no menu, and reachable only by a reader who already knows the chord.
func TestManifestRefusesAMenuThatIsNotBuilt(t *testing.T) {
	manifest := []byte(`[{"command":"open-settings","label":"Settings","key":",",
		"nativeMenu":"Preferences","nativeMenuLabel":"Settings…","nativeMenuGroup":1}]`)

	_, err := loadShortcutDefinitions(manifest)

	if err == nil {
		t.Fatal("expected a manifest naming an unbuilt menu to be refused")
	}
	if !strings.Contains(err.Error(), "Preferences") {
		t.Fatalf("the refusal does not name the menu: %v", err)
	}
}

// A label without a menu to put it on is the same gap from the other side.
func TestManifestRefusesAMenuLabelWithNoMenu(t *testing.T) {
	manifest := []byte(`[{"command":"save","label":"Save","key":"s","nativeMenuLabel":"Save","nativeMenuGroup":1}]`)

	_, err := loadShortcutDefinitions(manifest)

	if err == nil {
		t.Fatal("expected a menu label with no menu to be refused")
	}
}

func TestManifestRefusesAMenuCommandWithoutALabel(t *testing.T) {
	_, err := loadShortcutDefinitions([]byte(`[
		{"command":"save","label":"Save","key":"s","shift":false,"nativeMenuGroup":2}
	]`))

	if err == nil || !strings.Contains(err.Error(), "menu label") {
		t.Fatalf("got %v", err)
	}
}

// A command may be on a menu with no key, and two such do not share one.
func TestManifestAllowsMenuCommandsWithoutAKey(t *testing.T) {
	_, err := loadShortcutDefinitions([]byte(`[
		{"command":"highlight","label":"Highlight","key":"","nativeMenu":"Format","nativeMenuLabel":"Highlight","nativeMenuGroup":1},
		{"command":"strike","label":"Strike","key":"","nativeMenu":"Format","nativeMenuLabel":"Strike","nativeMenuGroup":1}
	]`))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := loadShortcutDefinitions([]byte(`[{"command":"save","label":"Save","key":""}]`)); err == nil {
		t.Fatal("expected a command with neither a key nor a menu to be refused")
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
	// The settings panel tells the reader "Every shortcut it answers is on the
	// menu bar, beside the command it runs", and menu.go opens by saying the
	// same. Nothing held the manifest to it. Checked here rather than in the
	// loader because it is a promise about what this app ships, not about the
	// shape a manifest must have - and putting it in the loader would make every
	// fixture above carry three fields it does not care about.
	//
	// The comment in hooks/use-app-commands.ts had already drifted the other
	// way, still saying toggle sidebar and toggle source have no menu item long
	// after both were given one under View.
	for _, definition := range definitions {
		if definition.NativeMenu == "" {
			t.Errorf("shortcut %q is on no menu, so the settings panel's promise is false", definition.Command)
		}
	}
}

// A reader who found a command on a menu looks for it by that name in the
// palette and the guide, which show the label.
func TestTheMenuAndThePaletteNameACommandAlike(t *testing.T) {
	for _, shortcut := range shortcutDefinitions {
		onMenu := strings.TrimSuffix(shortcut.NativeMenuLabel, "…")
		if onMenu != "" && !strings.EqualFold(onMenu, shortcut.Label) {
			t.Errorf("%s is %q on the menu and %q in the palette", shortcut.Command, onMenu, shortcut.Label)
		}
	}
}
