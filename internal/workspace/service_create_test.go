package workspace

import (
	"path/filepath"
	"testing"
)

func TestCreateAddsMarkdownExtensionToDottedNames(t *testing.T) {
	root := t.TempDir()
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	document, err := service.Create(root, "2026-08-19.notes")
	if err != nil {
		t.Fatalf("a dot in the name is not an extension: %v", err)
	}
	if !document.Applied || document.Warning != "" || document.Identity == "" {
		t.Fatalf("unexpected creation outcome: %#v", document)
	}
	if document.Document.Identity != document.Identity {
		t.Fatalf("document/result identity mismatch: %#v", document)
	}
	if document.Document.Name != "2026-08-19.notes.md" {
		t.Fatalf("unexpected name: %q", document.Document.Name)
	}
}

func TestCreateRefusesNamesTheTreeWouldHide(t *testing.T) {
	root := t.TempDir()
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	if _, err := service.Create(root, ".notes.md"); err == nil {
		t.Fatal("a dot-leading name is created but never shown in the tree")
	}
}

func TestCreateReportsAnExistingDocumentPlainly(t *testing.T) {
	root := t.TempDir()
	mustWrite(t, filepath.Join(root, "note.md"), "# Note\n")
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	_, err := service.Create(root, "note.md")
	if err == nil {
		t.Fatal("expected a refusal")
	}
	if err.Error() != `"note.md" already exists` {
		t.Fatalf("the reader should not see a raw filesystem error, got: %v", err)
	}
}
