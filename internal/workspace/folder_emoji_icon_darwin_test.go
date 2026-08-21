//go:build darwin

package workspace

import (
	"os"
	"path/filepath"
	"testing"

	"golang.org/x/sys/unix"
)

// A folder's custom icon lives in an "Icon\r" file inside it, and the folder is
// flagged as having one. Both are what Finder reads, so both are what this checks.
func TestSettingAnEmojiGivesTheFolderACustomIcon(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	folder := filepath.Join(root, "notes")
	if err := os.Mkdir(folder, 0o755); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, folder)

	if _, err := service.SetFolderEmojiIcon(folder, "📓", identity); err != nil {
		t.Fatal(err)
	}

	if _, err := os.Stat(filepath.Join(folder, "Icon\r")); err != nil {
		t.Fatalf("no custom icon file was written: %v", err)
	}
	if !hasCustomIconFlag(t, folder) {
		t.Fatal("the folder is not flagged as having a custom icon")
	}
}

func TestSettingAnEmojiOnADocumentIsRefused(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("# Note\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, path)

	_, err := service.SetFolderEmojiIcon(path, "📓", identity)

	if err == nil || err.Error() != "an icon can be set only on a folder" {
		t.Fatalf("got %v", err)
	}
}

func TestSettingAnEmptyEmojiAsksForOne(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	folder := filepath.Join(root, "notes")
	if err := os.Mkdir(folder, 0o755); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, folder)

	_, err := service.SetFolderEmojiIcon(folder, "   ", identity)

	if err == nil || err.Error() != "choose a character for the icon" {
		t.Fatalf("got %v", err)
	}
}

// The reset that already existed must clear what the emoji set.
func TestResettingRemovesAnEmojiIcon(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	folder := filepath.Join(root, "notes")
	if err := os.Mkdir(folder, 0o755); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, folder)
	if _, err := service.SetFolderEmojiIcon(folder, "📓", identity); err != nil {
		t.Fatal(err)
	}

	if _, err := service.ResetFinderIcon(folder, currentIdentity(t, service, folder)); err != nil {
		t.Fatal(err)
	}

	if hasCustomIconFlag(t, folder) {
		t.Fatal("the folder is still flagged as having a custom icon")
	}
}

// Read straight from the attribute Finder keeps the flag in, rather than through
// mdls, which reads the Spotlight index and lags behind the file.
func hasCustomIconFlag(t *testing.T, path string) bool {
	t.Helper()
	info := make([]byte, 32)
	size, err := unix.Getxattr(path, "com.apple.FinderInfo", info)
	if err != nil || size < 10 {
		return false
	}
	return (uint16(info[8])<<8|uint16(info[9]))&0x0400 != 0
}

// An emoji is rarely one code point, and the drawing has to take the whole
// cluster: a family is seven of them, a raised hand plus a tone is two.
func TestDrawingAComposedEmojiGivesTheFolderAnIcon(t *testing.T) {
	for _, icon := range []string{"👨‍👩‍👧‍👦", "👍🏽", "🇰🇷"} {
		root := resolvedTempDir(t)
		service := NewService()
		if _, err := service.Open(root); err != nil {
			t.Fatal(err)
		}
		folder := filepath.Join(root, "notes")
		if err := os.Mkdir(folder, 0o755); err != nil {
			t.Fatal(err)
		}
		identity := currentIdentity(t, service, folder)

		if _, err := service.SetFolderEmojiIcon(folder, icon, identity); err != nil {
			t.Fatalf("%q: %v", icon, err)
		}
		if !hasCustomIconFlag(t, folder) {
			t.Fatalf("%q left the folder without a custom icon", icon)
		}
	}
}
