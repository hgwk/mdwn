//go:build darwin

package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Every refusal in this app names the item and says what could not be done to it.
// These three did not: assigning a colour to a read-only document answered with
// the bare errno "permission denied", measured in the running app, and the icon
// paths answered "could not update Finder icon" with no subject at all.

func TestColouringARefusingDocumentNamesItAndTheColour(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "plain.md")
	if err := os.WriteFile(path, []byte("# Plain\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, path)
	if err := os.Chmod(path, 0o444); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(path, 0o644) })

	_, err := service.SetFinderLabel(path, identity, 6)

	if err == nil {
		t.Skip("this filesystem allows the metadata write on a read-only file")
	}
	if strings.Contains(err.Error(), root) {
		t.Fatalf("leaks an absolute path: %v", err)
	}
	if err.Error() != `"plain.md" cannot be given a color with the current permissions. Allow changing it, then try again` {
		t.Fatalf("got %q", err.Error())
	}
}

func TestSettingAnIconOnARefusingFolderNamesIt(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	folder := filepath.Join(root, "locked")
	if err := os.Mkdir(folder, 0o755); err != nil {
		t.Fatal(err)
	}
	identity := currentIdentity(t, service, folder)
	if err := os.Chmod(folder, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(folder, 0o755) })

	_, err := service.SetFolderEmojiIcon(folder, "📓", identity)

	if err == nil {
		t.Fatal("expected a refusal")
	}
	if err.Error() != `"locked" cannot be given an icon` {
		t.Fatalf("got %q", err.Error())
	}
}
