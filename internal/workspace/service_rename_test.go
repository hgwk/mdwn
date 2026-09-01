package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestRenameFolderReturnsUpdatedTree(t *testing.T) {
	root := t.TempDir()
	oldFolder := filepath.Join(root, "drafts")
	if err := os.Mkdir(oldFolder, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(oldFolder, "note.md"), []byte("note"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, oldFolder)
	result, err := service.Rename(oldFolder, "archive", identity)
	if err != nil {
		t.Fatal(err)
	}
	if result.NewPath != filepath.Join(root, "archive") || len(result.Workspace.Tree) != 1 || result.Workspace.Tree[0].Name != "archive" {
		t.Fatalf("unexpected rename result: %#v", result)
	}
}

func TestRenameDoesNotOverwrite(t *testing.T) {
	root := t.TempDir()
	first := filepath.Join(root, "first.md")
	if err := os.WriteFile(first, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "second.md"), nil, 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, first)
	if _, err := service.Rename(first, "second.md", identity); err == nil {
		t.Fatal("expected existing destination to be rejected")
	}
}

// A dot in a name is not always a file type. Create already says so - it turns
// "2026-08-19.notes" into "2026-08-19.notes.md" - and renaming must agree, or a
// reader can make a name at one door that the other refuses.
func TestRenameTreatsOnlyAMarkdownSuffixAsAnExtension(t *testing.T) {
	for _, requested := range []string{"Release v1.2", "2026-08-19.notes", "plain"} {
		t.Run(requested, func(t *testing.T) {
			root := t.TempDir()
			document := filepath.Join(root, "note.md")
			if err := os.WriteFile(document, []byte("body"), 0o644); err != nil {
				t.Fatal(err)
			}
			service := NewService()
			if _, err := service.Open(root); err != nil {
				t.Fatal(err)
			}
			created, err := service.Create(root, requested)
			if err != nil {
				t.Fatalf("create refused %q, so rename has nothing to agree with: %v", requested, err)
			}
			renamed, err := service.Rename(document, requested+"-renamed", currentIdentity(t, service, document))
			if err != nil {
				t.Fatalf("rename refused %q which create accepted: %v", requested, err)
			}
			wantSuffix := ".md"
			if filepath.Ext(created.Document.Path) != wantSuffix || filepath.Ext(renamed.NewPath) != wantSuffix {
				t.Fatalf("create gave %q and rename gave %q; both should end in .md", created.Document.Path, renamed.NewPath)
			}
		})
	}
}

// A document keeps its own suffix, so renaming a .markdown file to a bare name
// does not quietly convert it to .md.
func TestRenameKeepsTheDocumentsOwnMarkdownSuffix(t *testing.T) {
	root := t.TempDir()
	document := filepath.Join(root, "note.markdown")
	if err := os.WriteFile(document, []byte("body"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	renamed, err := service.Rename(document, "Release v1.2", currentIdentity(t, service, document))
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Base(renamed.NewPath) != "Release v1.2.markdown" {
		t.Fatalf("suffix not kept: %q", renamed.NewPath)
	}
}

// A file that is not a document cannot be renamed through the workspace at all;
// it is refused before any naming rule is consulted. (Removing the suffix
// refusal in Rename does not make this pass, which is how we know.)
func TestRenameRefusesAFileThatIsNotADocument(t *testing.T) {
	root := t.TempDir()
	other := filepath.Join(root, "sheet.csv")
	if err := os.WriteFile(other, []byte("a,b"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Rename(other, "Release v1.2", ""); err == nil {
		t.Fatal("expected a non-markdown file to stay refused")
	}
}

// A name too long for the volume is the reader's typed name, not the document
// they were renaming. The rename field has no length limit, so pasting a line
// of prose into it reaches this.
func TestRenameNamesTheTooLongNameAndNotTheDocument(t *testing.T) {
	root := t.TempDir()
	document := filepath.Join(root, "note.md")
	if err := os.WriteFile(document, []byte("body"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	requested := strings.Repeat("가", 300)
	_, err := service.Rename(document, requested, currentIdentity(t, service, document))
	if err == nil {
		t.Fatal("expected a name past the volume's limit to be refused")
	}
	if strings.Contains(err.Error(), "note.md") {
		t.Fatalf("refusal blames the document being renamed: %v", err)
	}
	if !strings.Contains(err.Error(), "가") {
		t.Fatalf("refusal does not name what was typed: %v", err)
	}
	if len(err.Error()) > 200 {
		t.Fatalf("refusal is unbounded (%d bytes)", len(err.Error()))
	}
}
