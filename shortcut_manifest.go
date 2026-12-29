package main

import (
	_ "embed"
	"encoding/json"
	"fmt"

	"github.com/wailsapp/wails/v2/pkg/menu/keys"
)

type shortcutDefinition struct {
	Command         string `json:"command"`
	Label           string `json:"label"`
	Key             string `json:"key"`
	Shift           bool   `json:"shift"`
	Alt             bool   `json:"alt"`
	NativeMenu      string `json:"nativeMenu"`
	NativeMenuLabel string `json:"nativeMenuLabel"`
	NativeMenuGroup int    `json:"nativeMenuGroup"`
}

//go:embed frontend/src/lib/shortcuts.json
var shortcutManifestJSON []byte

var shortcutDefinitions = mustLoadShortcutDefinitions()

func mustLoadShortcutDefinitions() []shortcutDefinition {
	definitions, err := loadShortcutDefinitions(shortcutManifestJSON)
	if err != nil {
		panic(err)
	}
	return definitions
}

// loadShortcutDefinitions refuses a manifest the app could not honour rather than
// starting with it. The frontend reads this same JSON and the native menu is built
// from the same bytes, so the two cannot drift from each other - but they can both
// carry the same mistake, and each of these is a mistake that would be quiet:
// a command with nothing to trigger it, two commands claiming one name, a menu row
// with no label, or two commands claiming one key, where the second is simply
// unreachable and the File menu shows the same shortcut twice.
// The menus applicationMenu builds. Named here so the manifest is checked against
// them when it loads rather than silently losing an entry at menu-build time.
var nativeMenus = map[string]struct{}{"File": {}, "Format": {}, "View": {}}

func loadShortcutDefinitions(manifest []byte) ([]shortcutDefinition, error) {
	var definitions []shortcutDefinition
	if err := json.Unmarshal(manifest, &definitions); err != nil {
		return nil, fmt.Errorf("parse shortcut manifest: %w", err)
	}
	commands := make(map[string]struct{}, len(definitions))
	combinations := make(map[string]string, len(definitions))
	for _, definition := range definitions {
		if definition.Command == "" || definition.Label == "" ||
			(definition.Key == "" && definition.NativeMenuLabel == "") {
			return nil, fmt.Errorf("shortcut manifest contains an incomplete command")
		}
		if _, duplicate := commands[definition.Command]; duplicate {
			return nil, fmt.Errorf("shortcut manifest repeats %q", definition.Command)
		}
		commands[definition.Command] = struct{}{}
		combination := definition.Key
		if definition.Shift {
			combination = "shift+" + combination
		}
		if definition.Alt {
			combination = "alt+" + combination
		}
		if owner, taken := combinations[combination]; taken && definition.Key != "" {
			return nil, fmt.Errorf(
				"shortcut manifest gives %q to both %q and %q", combination, owner, definition.Command,
			)
		}
		combinations[combination] = definition.Command
		// The three menu fields travel together. Any one of them alone is an
		// entry that looks like it is on the menu bar and is not.
		if (definition.NativeMenu != "" || definition.NativeMenuGroup > 0) && definition.NativeMenuLabel == "" {
			return nil, fmt.Errorf("native shortcut %q has no menu label", definition.Command)
		}
		// A label with no menu, or a menu nobody builds, is an entry that is in
		// the manifest and on no menu bar - reachable only by a reader who
		// already knows the chord, which is the thing menus exist to avoid.
		if definition.NativeMenuLabel != "" {
			if _, built := nativeMenus[definition.NativeMenu]; !built {
				return nil, fmt.Errorf(
					"shortcut %q names menu %q, which is not one the app builds",
					definition.Command, definition.NativeMenu,
				)
			}
		}
	}
	return definitions, nil
}

// shiftedBrackets are what a shifted bracket types. A Mac menu matches the
// character a chord produces, so Cmd+Shift+] is the key equivalent "}" - an
// item given "]" with Shift never fires.
var shiftedBrackets = map[string]string{"]": "}", "[": "{"}

func nativeShortcutAccelerator(definition shortcutDefinition) *keys.Accelerator {
	if definition.Key == "" {
		return nil
	}
	if shifted, ok := shiftedBrackets[definition.Key]; ok && definition.Shift && !definition.Alt {
		return &keys.Accelerator{Key: shifted, Modifiers: []keys.Modifier{keys.CmdOrCtrlKey}}
	}
	modifiers := []keys.Modifier{keys.CmdOrCtrlKey}
	if definition.Shift {
		modifiers = append(modifiers, keys.ShiftKey)
	}
	if definition.Alt {
		modifiers = append(modifiers, keys.OptionOrAltKey)
	}
	return &keys.Accelerator{Key: definition.Key, Modifiers: modifiers}
}
