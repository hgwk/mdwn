package main

import (
	"embed"
	"encoding/json"
	"errors"
	"slices"
	"strings"

	"MDWN/internal/macshell"
)

// The interface's words in each language but English, which is the key to them.
// The frontend reads the same files.
//
//go:embed frontend/src/locales/ko.json frontend/src/locales/ja.json
var locales embed.FS

var languages = []string{"en", "ko", "ja"}

type catalog struct {
	Interface map[string]string `json:"interface"`
	// What only the native menus say.
	Menu map[string]string `json:"menu"`
}

// words are those of a language, and none for English or one there is no file of.
func words(language string) catalog {
	var said catalog
	if data, err := locales.ReadFile("frontend/src/locales/" + language + ".json"); err == nil {
		_ = json.Unmarshal(data, &said)
	}
	return said
}

func (c catalog) say(text string) string {
	if said, known := c.Interface[text]; known {
		return said
	}
	return text
}

// menuWords are the menus' titles by the English ones. A command is called what
// the palette calls it, with the dots that say it asks something first.
func menuWords(language string) map[string]string {
	catalog := words(language)
	titles := catalog.Menu
	if titles == nil {
		return map[string]string{}
	}
	for _, shortcut := range shortcutDefinitions {
		said, known := catalog.Interface[shortcut.Label]
		if !known {
			continue
		}
		if strings.HasSuffix(shortcut.NativeMenuLabel, "…") {
			said += "…"
		}
		titles[shortcut.NativeMenuLabel] = said
	}
	return titles
}

// Language is the one the app was opened in.
func (a *App) Language() string { return macshell.Language() }

// ChosenLanguage is what the reader chose for this app alone, or "", and whether
// the system keeps such a choice.
type ChosenLanguage struct {
	Language  string `json:"language"`
	Available bool   `json:"available"`
}

func (a *App) LanguageChoice() ChosenLanguage {
	chosen, available := macshell.LanguageChoice()
	// System Settings writes one with its region, as in ko-KR.
	chosen, _, _ = strings.Cut(chosen, "-")
	if !slices.Contains(languages, chosen) {
		chosen = ""
	}
	return ChosenLanguage{Language: chosen, Available: available}
}

func (a *App) ChooseLanguage(language string) error {
	if language != "" && !slices.Contains(languages, language) {
		return errors.New("MDWN does not have that language")
	}
	macshell.ChooseLanguage(language)
	return nil
}
