//go:build windows

package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestExternalFileUsesWindowsCaseInsensitiveContainment(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "Note.md")
	if err := os.WriteFile(path, []byte("case\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	document, err := service.ReadExternalFile(strings.ToUpper(path), "", "")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.EqualFold(document.Path, path) {
		t.Fatalf("case variant mapped to %q, want %q", document.Path, path)
	}
}
