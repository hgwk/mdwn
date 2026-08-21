//go:build darwin || linux

package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/sys/unix"
)

func TestReadReportsADocumentInADirectoryThatTakesNoWrites(t *testing.T) {
	root := resolvedTempDir(t)
	frozen := filepath.Join(root, "frozen")
	if err := os.Mkdir(frozen, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(frozen, "note.md")
	if err := os.WriteFile(path, []byte("# note\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(frozen, 0o555); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(frozen, 0o755) })

	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	document, err := service.Read(path)
	if err != nil {
		t.Fatalf("the readable document must still open: %v", err)
	}
	if !document.ReadOnly {
		t.Fatal("opened without reporting that its directory rejects saves")
	}
	if _, err = service.Save(path, "# note\nedited\n", document.Version, document.Identity); err == nil {
		t.Fatal("saved into a directory that takes no writes")
	} else if !strings.Contains(err.Error(), "note.md") {
		t.Fatalf("refusal does not name the document: %v", err)
	}
}

func TestUnixTransientCapabilityErrorsAreNotReadOnly(t *testing.T) {
	for name, err := range map[string]error{
		"full": unix.ENOSPC, "stale": unix.ESTALE, "descriptors": unix.EMFILE,
	} {
		if got := unixSaveCapability(err); got != saveCapabilityUnknown {
			t.Errorf("%s: transient error became capability %v", name, got)
		}
	}
	for name, err := range map[string]error{"permission": os.ErrPermission, "filesystem": unix.EROFS} {
		if got := unixSaveCapability(err); got != saveCapabilityDenied {
			t.Errorf("%s: denial became capability %v", name, got)
		}
	}
	if got := unixSaveCapability(nil); got != saveCapabilityAllowed {
		t.Fatalf("successful access check became capability %v", got)
	}
}
