package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestFolderIconRefusesUnboundedTextBeforeCallingThePlatform(t *testing.T) {
	root := resolvedTempDir(t)
	folder := filepath.Join(root, "folder")
	if err := os.Mkdir(folder, 0o755); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}

	_, err = service.SetFolderEmojiIcon(folder, strings.Repeat("x", 17), snapshot.Tree[0].Identity)
	if err == nil || err.Error() != "choose one character for the icon" {
		t.Fatalf("unexpected refusal: %v", err)
	}
}
