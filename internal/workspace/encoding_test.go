package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A document's bytes reach the reader as a JSON string, and encoding/json
// replaces any byte sequence that is not valid UTF-8 with U+FFFD. The original
// byte is then unrecoverable, so the first autosave writes the replacement over
// it: a single keystroke in a Latin-1 note destroys every accented character in
// the file. MDWN cannot represent those bytes, so it must not open the file.
func TestReadRefusesAFileThatIsNotUTF8(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "latin1.md")
	if err := os.WriteFile(path, []byte("# Caf\xe9\n\nna\xefve\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	if _, err := service.Read(path); err == nil {
		t.Fatal("opened a file that is not UTF-8 text")
	} else if !strings.Contains(err.Error(), "is not UTF-8 text") {
		t.Fatalf("unexpected refusal: %v", err)
	} else if !strings.Contains(err.Error(), "latin1.md") {
		t.Fatalf("refusal does not name the document: %v", err)
	}
}

// The refusal has to be narrow. These all survive the round trip byte for byte
// and were verified doing so in the running app, so none of them may be caught.
func TestReadKeepsUnusualButValidUTF8(t *testing.T) {
	cases := map[string]string{
		"bom.md":     "\ufeff# BOM\n\nbody\n",
		"nul.md":     "# nul\n\nbefore\x00after\n",
		"korean.md":  "# 한글\n\n📝 emoji\n",
		"notrail.md": "# No trailing newline",
		"empty.md":   "",
	}
	root := resolvedTempDir(t)
	for name, content := range cases {
		if err := os.WriteFile(filepath.Join(root, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	for name, content := range cases {
		document, err := service.Read(filepath.Join(root, name))
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if document.Content != content {
			t.Fatalf("%s: content changed: %q", name, document.Content)
		}
	}
}

// Read refuses these bytes, so every other door that hands a Document to the
// reader has to refuse them too. Duplicate read the file itself and skipped the
// check: it returned the U+FFFD-replaced text with the *original* bytes' hash as
// the version, so the hash matched the file on disk and the next save was
// accepted rather than reported as a conflict. In the running app that turned
// the copy into replacement characters while the original stayed intact.
func TestDuplicateRefusesAFileThatIsNotUTF8(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "latin1.md")
	if err := os.WriteFile(path, []byte("# Caf\xe9\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	identity := currentIdentity(t, service, path)
	if _, err := service.Duplicate(path, identity); err == nil {
		t.Fatal("duplicated a file that is not UTF-8 text")
	} else if !strings.Contains(err.Error(), "is not UTF-8 text") {
		t.Fatalf("unexpected refusal: %v", err)
	} else if !strings.Contains(err.Error(), "latin1.md") {
		t.Fatalf("refusal does not name the document: %v", err)
	}

	// Refusing has to happen before anything is created, or the reader is left
	// with a copy they were told does not exist.
	entries, err := os.ReadDir(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 {
		names := make([]string, 0, len(entries))
		for _, entry := range entries {
			names = append(names, entry.Name())
		}
		t.Fatalf("refused duplicate still left files behind: %v", names)
	}
}
