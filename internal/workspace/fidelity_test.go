package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSavePreservesExactBytes(t *testing.T) {
	cases := map[string]string{
		"crlf":              "line one\r\nline two\r\n",
		"no trailing nl":    "# Title",
		"trailing spaces":   "word   \n",
		"tabs":              "\tindented\n",
		"bom":               "\ufeff# Title\n",
		"no final newline2": "a\n\nb",
	}
	for name, content := range cases {
		root := t.TempDir()
		path := filepath.Join(root, "note.md")
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
		service := NewService()
		if _, err := service.Open(root); err != nil {
			t.Fatal(err)
		}
		document, err := service.Read(path)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if document.Content != content {
			t.Errorf("%s: read changed the bytes\n in : %q\n out: %q", name, content, document.Content)
			continue
		}
		if _, err := service.Save(path, document.Content, document.Version, document.Identity); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		after, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if string(after) != content {
			t.Errorf("%s: save changed the bytes\n in : %q\n out: %q", name, content, string(after))
		}
	}
}
