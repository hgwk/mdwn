package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The frontend parses a save refusal and compares the quoted name against the
// document's own base name to decide which recovery to offer - see
// sameDocumentName in frontend/src/lib/document-save-issue.ts, which compares
// exactly. Shortening the name here for tidiness made every document with a base
// name over 48 characters fall through to a generic failure in the app, losing
// both the specific wording and the retry button. Shortening for display belongs
// in the banner.
func TestASaveRefusalQuotesTheWholeName(t *testing.T) {
	root := resolvedTempDir(t)
	name := strings.Repeat("d", 200) + ".md"
	path := filepath.Join(root, name)
	if err := os.WriteFile(path, []byte("# d\n"), 0o444); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(path, 0o644) })

	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}

	_, err = service.Save(path, "# d\nedited\n", document.Version, document.Identity)
	if err == nil {
		t.Fatal("saved a read-only document")
	}
	if !strings.Contains(err.Error(), `"`+name+`"`) {
		t.Errorf("refusal does not quote the whole name, so the frontend cannot match it: %v", err)
	}
	if strings.Contains(err.Error(), "…") {
		t.Errorf("refusal shortened the name the frontend compares: %v", err)
	}
}
