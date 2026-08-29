package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestRemovedWorkspaceReplacementIsNotAdopted(t *testing.T) {
	parent := resolvedTempDir(t)
	root := filepath.Join(parent, "notes")
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("original\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}

	moved := filepath.Join(parent, "notes-original")
	if err = os.Rename(root, moved); err != nil {
		t.Fatal(err)
	}
	if err = os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, []byte("original\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	for name, run := range map[string]func() error{
		"read": func() error { _, readErr := service.Read(path); return readErr },
		"save": func() error {
			_, saveErr := service.Save(path, "replacement overwritten\n", document.Version, document.Identity)
			return saveErr
		},
		"create":  func() error { _, createErr := service.CreateFolder(root, "new"); return createErr },
		"refresh": func() error { _, refreshErr := service.Refresh(); return refreshErr },
	} {
		err = run()
		if !errors.Is(err, ErrWorkspaceReplaced) {
			t.Errorf("%s adopted a different directory identity: %v", name, err)
		}
		want := ErrWorkspaceReplaced.Error() + `: "notes"`
		if err.Error() != want {
			t.Errorf("%s refusal = %q, want %q", name, err, want)
		}
		if strings.Contains(err.Error(), parent) {
			t.Errorf("%s leaked an absolute path: %v", name, err)
		}
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(data) != "original\n" {
		t.Fatalf("replacement workspace was modified: %q", data)
	}
	if _, err = os.Stat(filepath.Join(root, "new")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("replacement workspace received a new folder: %v", err)
	}

	// Explicit activation is the only operation allowed to adopt the new root.
	if _, err = service.Open(root); err != nil {
		t.Fatalf("explicit activation did not adopt replacement: %v", err)
	}
	if _, err = service.Read(path); err != nil {
		t.Fatalf("explicitly activated replacement is unusable: %v", err)
	}
}

func TestInternalRefreshKeepsTheOriginalWorkspaceIdentity(t *testing.T) {
	parent := resolvedTempDir(t)
	root := filepath.Join(parent, "notes")
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	originalInfo := service.rootInfo

	// This represents an operation's mutation followed by an external root swap
	// before its internal tree refresh.
	if err := os.WriteFile(filepath.Join(root, "made.md"), []byte("made\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(root, filepath.Join(parent, "notes-moved")); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}

	if _, err := service.Refresh(); !errors.Is(err, ErrWorkspaceReplaced) {
		t.Fatalf("internal refresh adopted replacement workspace: %v", err)
	}
	if !os.SameFile(service.rootInfo, originalInfo) {
		t.Fatal("internal refresh replaced the stored root identity")
	}
}

func TestWorkspaceSymlinkRetargetIsAReplacement(t *testing.T) {
	parent := resolvedTempDir(t)
	first := filepath.Join(parent, "first")
	second := filepath.Join(parent, "second")
	for _, directory := range []string{first, second} {
		if err := os.Mkdir(directory, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(directory, "note.md"), []byte(directory), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	root := filepath.Join(parent, "notes-link")
	if err := os.Symlink(first, root); err != nil {
		t.Skipf("symlinks unavailable: %v", err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(root); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(second, root); err != nil {
		t.Fatal(err)
	}

	_, err := service.Read(filepath.Join(root, "note.md"))
	if !errors.Is(err, ErrWorkspaceReplaced) {
		t.Fatalf("retargeted workspace alias was followed: %v", err)
	}
}

// Reading through a retargeted alias is refused, above. Saving through one is
// the half that would cost something: following it would put the reader's
// document into a folder that is not their workspace, under a name that may
// already mean something there. So the refusal is only half the assertion - the
// other half is that the folder the alias now points at is exactly as it was.
func TestSavingThroughARetargetedWorkspaceAliasWritesNothing(t *testing.T) {
	parent := resolvedTempDir(t)
	first := filepath.Join(parent, "first")
	second := filepath.Join(parent, "second")
	for _, directory := range []string{first, second} {
		if err := os.Mkdir(directory, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(first, "note.md"), []byte("# mine\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(second, "decoy.md"), []byte("# not mine\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	root := filepath.Join(parent, "notes-link")
	if err := os.Symlink(first, root); err != nil {
		t.Skipf("symlinks unavailable: %v", err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	document, err := service.Read(filepath.Join(root, "note.md"))
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Remove(root); err != nil {
		t.Fatal(err)
	}
	if err = os.Symlink(second, root); err != nil {
		t.Fatal(err)
	}

	_, saveErr := service.Save(filepath.Join(root, "note.md"), "# edited\n", document.Version, document.Identity)

	if !errors.Is(saveErr, ErrWorkspaceReplaced) {
		t.Fatalf("a save followed the retargeted alias: %v", saveErr)
	}
	if entries, readErr := os.ReadDir(second); readErr != nil || len(entries) != 1 || entries[0].Name() != "decoy.md" {
		t.Fatalf("the folder the alias now points at was written into: %v %#v", readErr, entries)
	}
	if kept, readErr := os.ReadFile(filepath.Join(first, "note.md")); readErr != nil || string(kept) != "# mine\n" {
		t.Fatalf("the original was changed: %v %q", readErr, string(kept))
	}
}
