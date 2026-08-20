package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A refusal names the item so the reader knows which one it is about, but the
// name comes from them and has no length. A 300 character name produced a 350
// character message: driven through the dialog in the running app, the unbreakable
// run of characters pushed the message and the text field past the right edge of
// the window. The reason is the useful part; the name only has to be recognisable.
func TestARefusalDoesNotEchoAnUnboundedName(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	long := strings.Repeat("a", 300)
	_, err := service.Create(root, long+".md")
	if err == nil {
		t.Fatal("created a file with a name the filesystem cannot hold")
	}
	message := err.Error()
	if len(message) > 120 {
		t.Errorf("refusal is %d characters long: %q", len(message), message)
	}
	if !strings.Contains(message, "file name too long") {
		t.Errorf("refusal no longer says why: %q", message)
	}
	if !strings.HasPrefix(strings.TrimPrefix(message, `"`), "aaaa") {
		t.Errorf("refusal no longer shows which name was refused: %q", message)
	}
	if !strings.Contains(message, "…") {
		t.Errorf("a shortened name should show that it was shortened: %q", message)
	}
}

// A name of ordinary length is still shown in full.
func TestARefusalShowsAnOrdinaryNameInFull(t *testing.T) {
	root := resolvedTempDir(t)
	if err := os.WriteFile(filepath.Join(root, "taken.md"), []byte("# t\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	_, err := service.Create(root, "taken.md")
	if err == nil {
		t.Fatal("created a file that already exists")
	}
	if !strings.Contains(err.Error(), `"taken.md"`) {
		t.Errorf("refusal does not name the document in full: %v", err)
	}
	if strings.Contains(err.Error(), "…") {
		t.Errorf("an ordinary name should not be shortened: %v", err)
	}
}
