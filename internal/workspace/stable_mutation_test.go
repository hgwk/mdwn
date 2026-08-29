//go:build darwin || linux || windows

package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestStableRenameRefusesAReplacedSource(t *testing.T) {
	root := resolvedTempDir(t)
	source := filepath.Join(root, "source.md")
	if err := os.WriteFile(source, []byte("original\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	resolved, expected, err := service.inspectStableEntry(source)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Rename(source, filepath.Join(root, "original.md")); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(source, []byte("replacement\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	destination := filepath.Join(root, "moved.md")
	_, err = service.renameResolvedStable(resolved, destination, expected)
	if err == nil || !strings.Contains(err.Error(), "changed before") {
		t.Fatalf("replacement source was moved: %v", err)
	}
	data, readErr := os.ReadFile(source)
	if readErr != nil || string(data) != "replacement\n" {
		t.Fatalf("replacement source changed: %q %v", data, readErr)
	}
	if _, statErr := os.Stat(destination); !os.IsNotExist(statErr) {
		t.Fatalf("destination was created: %v", statErr)
	}
}

func TestStableMutationsStillRejectNonMarkdownFiles(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "private.txt")
	if err := os.WriteFile(path, []byte("private\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	// Names the file, like every other refusal on this path. It used to say only
	// "only markdown files and folders are supported", about nothing in
	// particular.
	for _, refused := range []struct {
		what string
		err  error
	}{
		{"Rename", renameError(service, path)},
		{"Move", moveError(service, path, root)},
	} {
		if refused.err == nil {
			t.Fatalf("%s accepted a non-Markdown file", refused.what)
		}
		if !strings.Contains(refused.err.Error(), `"private.txt" is not a Markdown document or a folder`) {
			t.Fatalf("%s: %q", refused.what, refused.err.Error())
		}
	}
	if _, err := os.Stat(path); err != nil {
		t.Fatalf("rejected file was changed: %v", err)
	}
}

func TestPublicRenameRefusesSamePathReplacementIdentity(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("original\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	expected := snapshot.Tree[0].Identity
	if expected == "" {
		t.Fatal("tree omitted entry identity")
	}
	if err = os.Rename(path, filepath.Join(root, "old.md")); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, []byte("replacement\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	_, err = service.Rename(path, "renamed.md", expected)
	if !errors.Is(err, ErrEntryUnverified) {
		t.Fatalf("replacement identity was renamed: %v", err)
	}
	data, readErr := os.ReadFile(path)
	if readErr != nil || string(data) != "replacement\n" {
		t.Fatalf("replacement was changed: %q %v", data, readErr)
	}
}

func TestPublicMoveRefusesReplacementTargetIdentity(t *testing.T) {
	root := resolvedTempDir(t)
	source := filepath.Join(root, "note.md")
	target := filepath.Join(root, "target")
	if err := os.WriteFile(source, []byte("note\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(target, 0o755); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	sourceIdentity := currentIdentity(t, service, source)
	targetIdentity := currentIdentity(t, service, target)
	if err := os.Rename(target, filepath.Join(root, "target-old")); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(target, 0o755); err != nil {
		t.Fatal(err)
	}
	_, err := service.Move(source, target, sourceIdentity, targetIdentity)
	if !errors.Is(err, ErrEntryUnverified) {
		t.Fatalf("replacement target was accepted: %v", err)
	}
	if _, err = os.Stat(source); err != nil {
		t.Fatalf("source moved into replacement target: %v", err)
	}
}

func TestDuplicateRefusesSamePathReplacementIdentity(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("old\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	snapshot, err := service.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	expected := snapshot.Tree[0].Identity
	if err = os.Rename(path, filepath.Join(root, "old.md")); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, []byte("replacement\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	_, err = service.Duplicate(path, expected)
	if !errors.Is(err, ErrEntryUnverified) {
		t.Fatalf("replacement document was duplicated: %v", err)
	}
	if _, err = os.Stat(filepath.Join(root, "note copy.md")); !os.IsNotExist(err) {
		t.Fatalf("copy was created from replacement: %v", err)
	}
}

func TestStableMoveDoesNotUseAReplacementTargetFolder(t *testing.T) {
	root := resolvedTempDir(t)
	target := filepath.Join(root, "target")
	if err := os.Mkdir(target, 0o755); err != nil {
		t.Fatal(err)
	}
	source := filepath.Join(root, "source.md")
	if err := os.WriteFile(source, []byte("source\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	entry, err := service.openStableEntry(source)
	if err != nil {
		t.Fatal(err)
	}
	defer entry.Close()
	targetDirectory, err := service.openWorkspaceDirectory(target)
	if err != nil {
		t.Fatal(err)
	}
	defer targetDirectory.Close()
	movedTarget := filepath.Join(root, "target-old")
	err = os.Rename(target, movedTarget)
	if runtime.GOOS == "windows" {
		if err == nil {
			t.Fatal("Windows target folder moved despite its no-delete-share handle")
		}
		return
	}
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Mkdir(target, 0o755); err != nil {
		t.Fatal(err)
	}
	destination := filepath.Join(target, filepath.Base(source))
	_, err = service.renameStableEntry(entry, targetDirectory, filepath.Base(source), destination)
	if err == nil || !strings.Contains(err.Error(), "target folder changed") {
		t.Fatalf("replacement target was used: %v", err)
	}
	if _, err = os.Stat(source); err != nil {
		t.Fatalf("source moved despite target replacement: %v", err)
	}
	for _, candidate := range []string{
		filepath.Join(target, filepath.Base(source)), filepath.Join(movedTarget, filepath.Base(source)),
	} {
		if _, err = os.Stat(candidate); !os.IsNotExist(err) {
			t.Fatalf("source appeared at %q: %v", candidate, err)
		}
	}
}

func renameError(service *Service, path string) error {
	_, err := service.Rename(path, "renamed.txt", "")
	return err
}

func moveError(service *Service, path, destination string) error {
	_, err := service.Move(path, destination, "", "")
	return err
}
