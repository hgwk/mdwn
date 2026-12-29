package workspace

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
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

	first, err := service.SaveImage(document, ".PNG", []byte("one"), at, false)
	if err != nil || first != "pasted-image-20261111-135500.png" {
		t.Fatalf("first: %q %v", first, err)
	}
	second, err := service.SaveImage(document, ".png", []byte("two"), at, false)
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

	if _, err := service.SaveImage(filepath.Join(root, "notes", "day.md"), ".exe", []byte("x"), at, false); err == nil {
		t.Fatal("saved a file that is not a picture")
	}
	if _, err := service.SaveImage(filepath.Join(root, "notes", "missing.txt"), ".png", []byte("x"), at, false); err == nil {
		t.Fatal("saved beside something that is not a document")
	}
	if _, err := service.SaveImage(filepath.Join(t.TempDir(), "elsewhere.md"), ".png", []byte("x"), at, false); err == nil {
		t.Fatal("saved outside the workspace")
	}
}

func TestSaveImageInTheFolderForPicturesMakesItOnceAndNamesItInTheLink(t *testing.T) {
	root := t.TempDir()
	document := filepath.Join(root, "회의 기록", "오늘 할 일.md")
	if err := os.MkdirAll(filepath.Dir(document), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(document, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	at := time.Date(2026, 11, 11, 13, 55, 0, 0, time.UTC)

	for _, want := range []struct{ link, content string }{
		{"assets/pasted-image-20261111-135500.png", "one"},
		{"assets/pasted-image-20261111-135500-2.png", "two"},
	} {
		link, err := service.SaveImage(document, ".png", []byte(want.content), at, true)
		if err != nil || link != want.link {
			t.Fatalf("%q %v, want %q", link, err, want.link)
		}
		got, _, err := service.ReadImage("회의 기록/" + link)
		if err != nil || string(got) != want.content {
			t.Fatalf("%s: %q %v", link, got, err)
		}
	}
}

func TestSaveImageSpellsAFolderThatIsThereTheWayItIsListed(t *testing.T) {
	service, root := openedPasteWorkspace(t)
	if err := os.Mkdir(filepath.Join(root, "notes", "Assets"), 0o755); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, "notes", "assets")); err != nil {
		t.Skip("names keep their case here")
	}
	link, err := service.SaveImage(filepath.Join(root, "notes", "day.md"), ".png", []byte("x"), time.Now(), true)
	if err != nil || !strings.HasPrefix(link, "Assets/") {
		t.Fatalf("%q %v", link, err)
	}
}

func TestSaveImageSaysWhyTheFolderForPicturesCannotBeUsed(t *testing.T) {
	outside := t.TempDir()
	for why, prepare := range map[string]func(string) error{
		"is a file":             func(path string) error { return os.WriteFile(path, []byte("mine"), 0o644) },
		"is a symbolic link":    func(path string) error { return os.Symlink(outside, path) },
		"cannot be written to ": func(path string) error { return os.Mkdir(path, 0o555) },
	} {
		t.Run(why, func(t *testing.T) {
			service, root := openedPasteWorkspace(t)
			notes := filepath.Join(root, "notes")
			if err := prepare(filepath.Join(notes, "assets")); err != nil {
				t.Skip(err)
			}
			if why == "cannot be written to " && (runtime.GOOS == "windows" || os.Geteuid() == 0) {
				t.Skip("the mode does not keep this one out")
			}

			_, err := service.SaveImage(filepath.Join(notes, "day.md"), ".png", []byte("x"), time.Now(), true)

			if err == nil || !strings.Contains(err.Error(), `"assets" `+why) {
				t.Fatalf("%v", err)
			}
			for _, folder := range []string{notes, outside} {
				if pictures, _ := filepath.Glob(filepath.Join(folder, "*.png")); len(pictures) > 0 {
					t.Fatalf("put elsewhere: %v", pictures)
				}
			}
		})
	}
}
