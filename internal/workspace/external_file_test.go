package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestExternalFileInsideActiveWorkspaceUsesActiveRoot(t *testing.T) {
	root := resolvedTempDir(t)
	sub := filepath.Join(root, "sub")
	if err := os.Mkdir(sub, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(sub, "note.md")
	if err := os.WriteFile(path, []byte("nested\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	opened, err := NewService().OpenFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if opened.DocumentIdentity == "" || opened.WorkspaceIdentity == "" ||
		opened.Document.Identity != opened.DocumentIdentity {
		t.Fatal("temporary open omitted stable identities")
	}
	active := NewService()
	if _, err = active.Open(root); err != nil {
		t.Fatal(err)
	}
	document, err := active.ReadExternalFile(path, "", opened.DocumentIdentity)
	if err != nil {
		t.Fatalf("active workspace rejected its nested document: %v", err)
	}
	if document.Path != path || document.Content != "nested\n" {
		t.Fatalf("unexpected active document: %#v", document)
	}
	if _, err = active.ReadExternalFile(path, opened.WorkspaceIdentity, opened.DocumentIdentity); !errors.Is(err, ErrOpenedFileChanged) {
		t.Fatalf("a child workspace identity was accepted as the active root: %v", err)
	}
}

func TestExternalFileAliasMapsThroughTheActiveRealRoot(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Windows symlinks require optional privileges")
	}
	parent := resolvedTempDir(t)
	root := filepath.Join(parent, "notes")
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("aliased\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	alias := filepath.Join(parent, "alias")
	if err := os.Symlink(root, alias); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	document, err := service.ReadExternalFile(filepath.Join(alias, "note.md"), "", "")
	if err != nil {
		t.Fatal(err)
	}
	if document.Path != path || document.Content != "aliased\n" {
		t.Fatalf("alias did not map to active logical path: %#v", document)
	}
	aliasService := NewService()
	if _, err = aliasService.Open(alias); err != nil {
		t.Fatal(err)
	}
	document, err = aliasService.ReadExternalFile(path, "", "")
	if err != nil {
		t.Fatal(err)
	}
	if document.Path != filepath.Join(alias, "note.md") {
		t.Fatalf("real path did not map back to workspace alias: %#v", document)
	}
}

func TestExternalFileOutsideWorkspaceHasTypedPrivateRefusal(t *testing.T) {
	root := resolvedTempDir(t)
	outside := resolvedTempDir(t)
	path := filepath.Join(outside, "outside.md")
	if err := os.WriteFile(path, []byte("outside\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	_, err := service.ReadExternalFile(path, "", "")
	if !errors.Is(err, ErrOutsideWorkspace) {
		t.Fatalf("outside file did not return typed refusal: %v", err)
	}
	if strings.Contains(err.Error(), outside) || !strings.Contains(err.Error(), "outside.md") {
		t.Fatalf("outside refusal leaked or lost its basename: %v", err)
	}
}

func TestOpenedFileIdentityRejectsReplacementBeforeActivation(t *testing.T) {
	parent := resolvedTempDir(t)
	root := filepath.Join(parent, "notes")
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("same bytes\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	opened, err := NewService().OpenFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Rename(root, filepath.Join(parent, "notes-old")); err != nil {
		t.Fatal(err)
	}
	if err = os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, []byte("same bytes\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	active := NewService()
	if _, err = active.Open(root); err != nil {
		t.Fatal(err)
	}
	_, err = active.ReadExternalFile(path, opened.WorkspaceIdentity, opened.DocumentIdentity)
	if !errors.Is(err, ErrOpenedFileChanged) {
		t.Fatalf("stale temporary result was accepted after activation: %v", err)
	}
	if strings.Contains(err.Error(), parent) {
		t.Fatalf("identity refusal leaked an absolute path: %v", err)
	}
}

// Every other refusal in these two paths names the file - it cannot be read, it
// is outside the workspace - and this one said only "only markdown documents are
// supported". It is the one a reader reaches most easily: Open With on a .txt
// from Finder, or several files at once, where the sentence does not say which
// of them was turned away.
func TestOpeningANonMarkdownFileFromFinderNamesIt(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "notes.txt")
	if err := os.WriteFile(path, []byte("plain\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()

	_, err := service.OpenFile(path)

	if err == nil {
		t.Fatal("expected a refusal")
	}
	if strings.Contains(err.Error(), root) {
		t.Fatalf("leaks an absolute path: %v", err)
	}
	if !strings.Contains(err.Error(), `"notes.txt"`) {
		t.Fatalf("does not name the file: %q", err.Error())
	}
}

func TestOpeningANonMarkdownFileInsideTheWorkspaceNamesIt(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "notes.txt")
	if err := os.WriteFile(path, []byte("plain\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	_, err := service.resolveExternalMarkdown(path)

	if err == nil {
		t.Fatal("expected a refusal")
	}
	if strings.Contains(err.Error(), root) {
		t.Fatalf("leaks an absolute path: %v", err)
	}
	if !strings.Contains(err.Error(), `"notes.txt"`) {
		t.Fatalf("does not name the file: %q", err.Error())
	}
}
