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
	var definitions []shortcutDefinition
	if err := json.Unmarshal(shortcutManifestJSON, &definitions); err != nil {
		panic(fmt.Errorf("parse shortcut manifest: %w", err))
	}
	seen := make(map[string]struct{}, len(definitions))
	for _, definition := range definitions {
		if definition.Command == "" || definition.Label == "" || definition.Key == "" {
			panic("shortcut manifest contains an incomplete command")
		}
		if _, duplicate := seen[definition.Command]; duplicate {
			panic(fmt.Sprintf("shortcut manifest repeats %q", definition.Command))
		}
		seen[definition.Command] = struct{}{}
		if definition.NativeMenuGroup > 0 && definition.NativeMenuLabel == "" {
			panic(fmt.Sprintf("native shortcut %q has no menu label", definition.Command))
		}
	}
	return definitions
}

func nativeShortcutAccelerator(definition shortcutDefinition) *keys.Accelerator {
	if definition.Shift {
		return keys.Combo(definition.Key, keys.CmdOrCtrlKey, keys.ShiftKey)
	}
	return keys.CmdOrCtrl(definition.Key)
}
