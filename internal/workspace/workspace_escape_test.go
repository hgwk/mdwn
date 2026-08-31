package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Two layers ask whether a path escapes the workspace: resolveWithinRoot on the
// way in, and relativeWorkspacePath again before the directory walk, whose own
// comment says it "mirrors resolveWithinRoot so the second layer refuses what
// the first does". Two layers is the point; two hand-copied rules is not. The
// rule is easy to get subtly wrong in one place only - "..foo.md" is a perfectly
// ordinary document name that a HasPrefix(relative, "..") would turn away, and
// ".." alone escapes while "..foo.md" does not - so this feeds both layers the
// same paths and requires the same verdict.
func TestBothLayersAgreeOnWhatEscapesTheWorkspace(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	outside := filepath.Dir(root)
	cases := []struct {
		name    string
		path    string
		escapes bool
	}{
		{"a document at the top", filepath.Join(root, "note.md"), false},
		{"a document in a subfolder", filepath.Join(root, "sub", "note.md"), false},
		{"a name that merely starts with two dots", filepath.Join(root, "..foo.md"), false},
		{"a name that is entirely dots", filepath.Join(root, "...."), false},
		{"the parent folder itself", outside, true},
		{"a document in the parent folder", filepath.Join(outside, "elsewhere.md"), true},
		{"a walk back out through the parent", filepath.Join(root, "..", "elsewhere", "note.md"), true},
	}

	for _, item := range cases {
		t.Run(item.name, func(t *testing.T) {
			_, firstErr := service.resolveWithinRoot(item.path)
			_, secondErr := service.relativeWorkspacePath(item.path)
			firstRefused := firstErr != nil && strings.Contains(firstErr.Error(), "outside the workspace")
			secondRefused := secondErr != nil && strings.Contains(secondErr.Error(), "outside the workspace")
			if firstRefused != secondRefused {
				t.Fatalf("the layers disagree: resolveWithinRoot refused=%v (%v), relativeWorkspacePath refused=%v (%v)",
					firstRefused, firstErr, secondRefused, secondErr)
			}
			if firstRefused != item.escapes {
				t.Fatalf("escapes: got %v, want %v (%v)", firstRefused, item.escapes, firstErr)
			}
		})
	}
}

// The one the rule is easiest to break: a document whose name begins with two
// dots is inside the workspace and openable, and a rule written with a bare
// HasPrefix would refuse it.
func TestADocumentNamedWithLeadingDotsOpens(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "..plans.md")
	if err := os.WriteFile(path, []byte("# P\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}

	document, err := service.Read(path)
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	if document.Content != "# P\n" {
		t.Fatalf("content: %q", document.Content)
	}
}
