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
		"New Document", "New Folder", "Open Folder…", "Open Recent Folder…", "Quick Open…", "Search in Files…",
		"---", "Save", "Duplicate Document", "Past Versions…",
		"---", "Close Tab", "Reopen Closed Tab",
		"---", "Copy Reference for Agent", "Send Reference to Terminal…",
		"---", "Print…",
		"---", "Look for a New Version…", "Settings…",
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

// internal/macshell takes Settings from here to the application menu by its label,
// and Find and Replace from View to Edit. Off the Mac they stay where they are.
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
	want := []string{"Toggle Sidebar", "Toggle Outline", "---", "Find and Replace…", "Go to Heading…", "Command Palette…", "---", "Show Next Tab", "Show Previous Tab", "---", "Back", "Forward", "Next Changed Document", "Mark Changed Documents as Seen", "---", "Next Change", "Previous Change", "Put Back Text Before Change", "Keep Change", "Compare with Text Before Changes", "Clear Change Marks", "---", "Zoom In", "Zoom Out", "Actual Size"}
	if len(got) != len(want) {
		t.Fatalf("View menu:\n got %q\nwant %q", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("View menu at %d:\n got %q\nwant %q", i, got, want)
		}
	}
}

// macshell finds an item by its title in every menu, so none of these may be
// named like another.
func TestTheFormatMenuCarriesTheFormattingCommands(t *testing.T) {
	format := submenu(t, applicationMenu(&App{}), "Format")

	want := "Bold|Italic|Strikethrough|Highlight|Inline Code|---|Link|Task|---|" +
		"Heading 1|Heading 2|Heading 3|Heading 4|Heading 5|Heading 6|Body Text"
	if got := strings.Join(labels(format), "|"); got != want {
		t.Fatalf("Format menu:\n got %q\nwant %q", got, want)
	}
	keys := accelerators(format)
	if keys["Bold"] != "b" || keys["Heading 3"] != "3" || keys["Body Text"] != "0" {
		t.Fatalf("accelerators: %v", keys)
	}
	if _, given := keys["Highlight"]; given {
		t.Fatalf("Highlight has no key, and was given %q", keys["Highlight"])
	}
	seen := map[string]bool{}
	for _, shortcut := range shortcutDefinitions {
		if seen[shortcut.NativeMenuLabel] {
			t.Errorf("two items are named %q", shortcut.NativeMenuLabel)
		}
		seen[shortcut.NativeMenuLabel] = true
	}
}

func TestEveryShortcutTheAppAnswersIsOnAMenu(t *testing.T) {
	built := applicationMenu(&App{})
	onMenus := map[string]bool{}
	for _, title := range []string{"File", "Format", "View"} {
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

// The order Apple gives the menus: Edit before View. Edit and Window are roles,
// which carry no label here.
func TestTheMenusComeInTheOrderAMacKeepsThem(t *testing.T) {
	var got []string
	for _, item := range applicationMenu(&App{}).Items {
		switch item.Role {
		case menu.AppMenuRole:
			got = append(got, "app")
		case menu.EditMenuRole:
			got = append(got, "Edit")
		case menu.WindowMenuRole:
			got = append(got, "Window")
		default:
			got = append(got, item.Label)
		}
	}
	if want := "app File Edit Format View Window"; strings.Join(got, " ") != want {
		t.Fatalf("menu order: got %q, want %q", got, want)
	}
}

// An item the window would refuse is drawn dimmed. The frontend names what it
// would run; everything else on a menu is not.
func TestTheMenusAreToldWhatTheWindowWouldRun(t *testing.T) {
	enabled := menuItemStates([]string{"open-folder", "zoom-in"})
	if len(enabled) != len(shortcutDefinitions) {
		t.Fatalf("%d states for %d commands", len(enabled), len(shortcutDefinitions))
	}
	for label, on := range enabled {
		if want := label == "Open Folder…" || label == "Zoom In"; on != want {
			t.Errorf("%q enabled: got %v, want %v", label, on, want)
		}
	}
}
