package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestReadImageServesAPictureInsideTheWorkspace(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "assets"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "assets", "dot.png"), []byte("png"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	content, contentType, err := service.ReadImage("assets/dot.png")
	if err != nil || string(content) != "png" || contentType != "image/png" {
		t.Fatalf("got %q %q %v", content, contentType, err)
	}
}

func TestReadImageRefusesWhatIsNotAPictureInsideTheWorkspace(t *testing.T) {
	root := t.TempDir()
	outside := t.TempDir()
	for _, file := range []string{filepath.Join(root, "notes.md"), filepath.Join(outside, "secret.png")} {
		if err := os.WriteFile(file, []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink(filepath.Join(outside, "secret.png"), filepath.Join(root, "linked.png")); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	escape, _ := filepath.Rel(root, filepath.Join(outside, "secret.png"))
	for _, name := range []string{"notes.md", filepath.ToSlash(escape), "linked.png", "missing.png"} {
		if _, _, err := service.ReadImage(name); err == nil {
			t.Errorf("%s was served", name)
		}
	}
}
