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
func loadShortcutDefinitions(manifest []byte) ([]shortcutDefinition, error) {
	var definitions []shortcutDefinition
	if err := json.Unmarshal(manifest, &definitions); err != nil {
		return nil, fmt.Errorf("parse shortcut manifest: %w", err)
	}
	commands := make(map[string]struct{}, len(definitions))
	combinations := make(map[string]string, len(definitions))
	for _, definition := range definitions {
		if definition.Command == "" || definition.Label == "" || definition.Key == "" {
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
		if owner, taken := combinations[combination]; taken {
			return nil, fmt.Errorf(
				"shortcut manifest gives %q to both %q and %q", combination, owner, definition.Command,
			)
		}
		combinations[combination] = definition.Command
		if definition.NativeMenuGroup > 0 && definition.NativeMenuLabel == "" {
			return nil, fmt.Errorf("native shortcut %q has no menu label", definition.Command)
		}
	}
	return definitions, nil
}

func nativeShortcutAccelerator(definition shortcutDefinition) *keys.Accelerator {
	if definition.Shift {
		return keys.Combo(definition.Key, keys.CmdOrCtrlKey, keys.ShiftKey)
	}
	return keys.CmdOrCtrl(definition.Key)
}
