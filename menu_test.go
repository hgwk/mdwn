package main

import (
	"strings"
	"testing"

	"github.com/wailsapp/wails/v2/pkg/menu"
)

func submenu(t *testing.T, built *menu.Menu, title string) *menu.Menu {
	t.Helper()
	for _, item := range built.Items {
		if item.Label == title && item.SubMenu != nil {
			return item.SubMenu
		}
	}
	t.Fatalf("no %q menu was built", title)
	return nil
}

func labels(items *menu.Menu) []string {
	drawn := make([]string, 0, len(items.Items))
	for _, item := range items.Items {
		if item.Type == menu.SeparatorType {
			drawn = append(drawn, "---")
			continue
		}
		drawn = append(drawn, item.Label)
	}
	return drawn
}

func accelerators(items *menu.Menu) map[string]string {
	found := map[string]string{}
	for _, item := range items.Items {
		if item.Accelerator == nil {
			continue
		}
		found[item.Label] = strings.ToLower(string(item.Accelerator.Key))
	}
	return found
}

/*
  - The menu bar is where a reader looks for a shortcut, and it is the one surface
    here that cannot be read back from the running app - the native window takes no
    scripted keys without accessibility permission. So its shape is pinned rather
    than looked at.
*/
func TestTheFileMenuIsBuiltInTheOrderTheManifestGives(t *testing.T) {
	built := applicationMenu(&App{})

	got := labels(submenu(t, built, "File"))
	want := []string{
		"New Document", "New Folder", "Open Folder…", "Quick Open…", "Search in Files…",
		"---", "Save", "Duplicate Document",
		"---", "Close Tab",
		"---", "Settings…",
	}
	if len(got) != len(want) {
		t.Fatalf("File menu:\n got %q\nwant %q", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("File menu at %d:\n got %q\nwant %q", i, got, want)
		}
	}
}

// Settings would belong in the application menu, which Wails builds in
// Objective-C from a role with no way to add to it, so it ends File - and Cmd+,
// reaches it from anywhere regardless of which menu holds it.
func TestSettingsIsLastInFileAndKeepsItsAccelerator(t *testing.T) {
	built := applicationMenu(&App{})
	file := submenu(t, built, "File")

	drawn := labels(file)
	if drawn[len(drawn)-1] != "Settings…" {
		t.Fatalf("Settings is not last in File: %q", drawn)
	}
	if key := accelerators(file)["Settings…"]; key != "," {
		t.Fatalf("Settings accelerator: got %q, want \",\"", key)
	}
}

/*
  - These two are the whole reason a held modifier raises a guide: they were the
    only shortcuts with no menu item. A shortcut the menu bar cannot show is one a
    reader can only find by holding a key and hoping.
*/
func TestTheViewMenuCarriesTheShortcutsFileDoesNot(t *testing.T) {
	built := applicationMenu(&App{})

	got := labels(submenu(t, built, "View"))
	want := []string{"Toggle Sidebar", "---", "Go to Heading…", "Command Palette…", "---", "Show Next Tab", "Show Previous Tab", "---", "Back", "Forward", "---", "Zoom In", "Zoom Out", "Actual Size"}
	if len(got) != len(want) {
		t.Fatalf("View menu:\n got %q\nwant %q", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("View menu at %d:\n got %q\nwant %q", i, got, want)
		}
	}
}

func TestEveryShortcutTheAppAnswersIsOnAMenu(t *testing.T) {
	built := applicationMenu(&App{})
	onMenus := map[string]bool{}
	for _, title := range []string{"File", "View"} {
		for _, item := range submenu(t, built, title).Items {
			if item.Type != menu.SeparatorType {
				onMenus[item.Label] = true
			}
		}
	}

	for _, shortcut := range shortcutDefinitions {
		if !onMenus[shortcut.NativeMenuLabel] {
			t.Errorf("%q answers %s and no menu shows it", shortcut.Command, shortcut.Key)
		}
	}
}

// A Mac menu matches the character a chord types, so Cmd+Shift+] is "}" -
// the item has to be given that, or it never fires.
func TestShiftedBracketsAreGivenTheCharacterTheyType(t *testing.T) {
	for _, definition := range shortcutDefinitions {
		if definition.Command != "next-tab" && definition.Command != "previous-tab" {
			continue
		}
		accelerator := nativeShortcutAccelerator(definition)
		if accelerator.Key != "}" && accelerator.Key != "{" {
			t.Fatalf("%s: key %q", definition.Command, accelerator.Key)
		}
		if len(accelerator.Modifiers) != 1 {
			t.Fatalf("%s: modifiers %v", definition.Command, accelerator.Modifiers)
		}
	}
}
