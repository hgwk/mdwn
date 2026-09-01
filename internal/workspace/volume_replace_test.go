package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Replacing an existing document is an atomic exchange of two files, and that
// exchange is not something every volume can do: an HFS+ disk refuses it with a
// plain ENOTSUP. Measured on a real HFS+ image - reading worked, and the save
// came back as
//
//	"note.md" cannot be written here: operation not supported
//
// which is an errno, not a sentence. It sounds like a passing fault worth
// retrying, and it is neither: no save will ever succeed on that disk, and the
// reader is given nothing to do about it.
func TestSavingWhereTheVolumeCannotReplaceSaysWhatToDo(t *testing.T) {
	refusal := fmt.Errorf("%q cannot be replaced on this disk: %w", "note.md", ErrVolumeCannotReplace)
	message := refusal.Error()

	if !strings.Contains(message, `"note.md"`) {
		t.Fatalf("does not name the document: %s", message)
	}
	if strings.Contains(message, "operation not supported") {
		t.Fatalf("still says the errno: %s", message)
	}
	if !strings.Contains(message, "another disk") {
		t.Fatalf("does not say what can be done: %s", message)
	}
	// Replaced, not saved: a new document can be created on such a volume, and
	// the banner this sits under has already said the save failed.
	if strings.Contains(message, "cannot be saved") {
		t.Fatalf("repeats the banner and is wrong about new documents: %s", message)
	}
}

// The whole way through, on a volume that really cannot do it. Skipped unless one
// is mounted, because it needs a disk image; run here against HFS+.
func TestSavingOnAVolumeThatCannotReplace(t *testing.T) {
	root := os.Getenv("HFSROOT")
	if root == "" {
		t.Skip("no volume given that cannot exchange files")
	}
	work := filepath.Join(root, "workspace")
	if err := os.MkdirAll(work, 0o755); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(work) })
	path := filepath.Join(work, "note.md")
	if err := os.WriteFile(path, []byte("# before\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(work); err != nil {
		t.Fatal(err)
	}
	document, err := service.Read(path)
	if err != nil {
		t.Fatalf("reading is fine on such a volume: %v", err)
	}

	_, saveErr := service.Save(path, "# after\n", document.Version, document.Identity)

	if saveErr == nil {
		t.Skip("this volume can exchange files after all")
	}
	if !errors.Is(saveErr, ErrVolumeCannotReplace) {
		t.Fatalf("not reported as a volume that cannot replace: %v", saveErr)
	}
	if strings.Contains(saveErr.Error(), "operation not supported") {
		t.Fatalf("still says the errno: %v", saveErr)
	}
	// The document it could not replace is exactly as it was.
	on, readErr := os.ReadFile(path)
	if readErr != nil || string(on) != "# before\n" {
		t.Fatalf("the document was disturbed: %q %v", string(on), readErr)
	}
}
