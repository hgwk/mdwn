package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestReadToCompareLeavesTheOpenFolderAlone(t *testing.T) {
	root, elsewhere := t.TempDir(), t.TempDir()
	inside, outside := filepath.Join(root, "in.md"), filepath.Join(elsewhere, "out.md")
	for path, text := range map[string]string{inside: "in", outside: "out", filepath.Join(elsewhere, "a.txt"): "no"} {
		if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Mkdir(filepath.Join(elsewhere, "folder.md"), 0o755); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if document, err := service.ReadToCompare(outside); err != nil || document.Content != "out" {
		t.Fatalf("with no folder open: %+v, %v", document, err)
	}
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	if document, err := service.ReadToCompare(outside); err != nil || document.Content != "out" || document.Path != outside {
		t.Fatalf("%+v, %v", document, err)
	}
	// Known by the path the folder lists it by, however it was named.
	link := filepath.Join(elsewhere, "link")
	if err := os.Symlink(root, link); err == nil {
		if document, err := service.ReadToCompare(filepath.Join(link, "in.md")); err != nil || document.Path != inside {
			t.Fatalf("%+v, %v", document, err)
		}
	}
	if service.Root() != root {
		t.Fatalf("the open folder became %s", service.Root())
	}
	for name, reason := range map[string]string{"gone.md": "could not be found", "a.txt": "not a Markdown", "folder.md": "folder.md"} {
		_, err := service.ReadToCompare(filepath.Join(elsewhere, name))
		if err == nil || !strings.Contains(err.Error(), reason) || strings.Contains(err.Error(), elsewhere) {
			t.Errorf("%s: %v", name, err)
		}
	}
}
