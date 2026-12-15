package workspace

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func openedPasteWorkspace(t *testing.T) (*Service, string) {
	t.Helper()
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "notes"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "notes", "day.md"), []byte("# Day\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	return service, root
}

func TestSaveImageWritesBesideTheDocumentWithoutReplacingAnything(t *testing.T) {
	service, root := openedPasteWorkspace(t)
	at := time.Date(2026, 11, 11, 13, 55, 0, 0, time.UTC)
	document := filepath.Join(root, "notes", "day.md")

	first, err := service.SaveImage(document, ".PNG", []byte("one"), at)
	if err != nil || first != "pasted-image-20261111-135500.png" {
		t.Fatalf("first: %q %v", first, err)
	}
	second, err := service.SaveImage(document, ".png", []byte("two"), at)
	if err != nil || second != "pasted-image-20261111-135500-2.png" {
		t.Fatalf("second: %q %v", second, err)
	}
	for name, want := range map[string]string{first: "one", second: "two"} {
		got, err := os.ReadFile(filepath.Join(root, "notes", name))
		if err != nil || string(got) != want {
			t.Fatalf("%s: %q %v", name, got, err)
		}
	}
}

func TestSaveImageRefusesWhatIsNotAPictureOrNotADocument(t *testing.T) {
	service, root := openedPasteWorkspace(t)
	at := time.Now()

	if _, err := service.SaveImage(filepath.Join(root, "notes", "day.md"), ".exe", []byte("x"), at); err == nil {
		t.Fatal("saved a file that is not a picture")
	}
	if _, err := service.SaveImage(filepath.Join(root, "notes", "missing.txt"), ".png", []byte("x"), at); err == nil {
		t.Fatal("saved beside something that is not a document")
	}
	if _, err := service.SaveImage(filepath.Join(t.TempDir(), "elsewhere.md"), ".png", []byte("x"), at); err == nil {
		t.Fatal("saved outside the workspace")
	}
}
