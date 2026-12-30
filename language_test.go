package main

import (
	"strings"
	"testing"

	"github.com/wailsapp/wails/v2/pkg/menu"
)

// The titles Wails and internal/macshell give, which are in no table of ours.
var systemTitles = []string{
	"About MDWN", "Hide MDWN", "Hide Others", "Show All", "Quit MDWN", "Edit", "Undo", "Redo", "Cut", "Copy", "Paste",
	"Paste and Match Style", "Delete", "Select All", "Speech", "Start Speaking", "Stop Speaking", "Window", "Minimize",
	"Zoom", "Full Screen", "Help",
}

func TestEveryMenuTitleHasWordsInEachLanguage(t *testing.T) {
	titles := append([]string{}, systemTitles...)
	var collect func(*menu.Menu)
	collect = func(from *menu.Menu) {
		for _, item := range from.Items {
			if item.Label != "" {
				titles = append(titles, item.Label)
			}
			if item.SubMenu != nil {
				collect(item.SubMenu)
			}
		}
	}
	collect(applicationMenu(&App{}))
	for _, language := range languages[1:] {
		said := menuWords(language)
		// Two alike could not be told apart by whoever reads them.
		seen := map[string]string{}
		for _, title := range titles {
			word := said[title]
			if word == "" {
				t.Errorf("%s has no words for the menu title %q", language, title)
			}
			if strings.HasSuffix(title, "…") != strings.HasSuffix(word, "…") {
				t.Errorf("%s: %q and %q do not both ask something first", language, title, word)
			}
			if other, taken := seen[word]; taken && other != title {
				t.Errorf("%s calls both %q and %q %q", language, other, title, word)
			}
			seen[word] = title
		}
	}
}

func TestEnglishAndAnUnknownLanguageHaveNoWordsOfTheirOwn(t *testing.T) {
	for _, language := range []string{"en", "fr", "", "../ko"} {
		if said := menuWords(language); len(said) != 0 {
			t.Errorf("%q has %d menu words", language, len(said))
		}
	}
	if got := words("ko").say("Open Markdown Folder"); got == "Open Markdown Folder" {
		t.Error("the folder picker has no Korean title")
	}
}

func TestOnlyALanguageOfTheAppsCanBeChosen(t *testing.T) {
	for _, language := range []string{"fr", "ko-KR", "../ko"} {
		if (&App{}).ChooseLanguage(language) == nil {
			t.Errorf("%q was chosen", language)
		}
	}
}
