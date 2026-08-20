package workspace

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// The frontend does not merely phrase-match a save refusal: classifyDocumentSaveFailure
// reads a Go-quoted name off the front (readGoQuotedName), compares it to the
// document's own base name (sameDocumentName, an exact comparison), and only then
// looks at the phrase that follows. A refusal that loses either half falls through
// to a generic failure, taking the specific wording and the recovery button with
// it - which is exactly what happened when the name was shortened for tidiness.
//
// error_contract_test.go pins the phrases. This pins the shape they arrive in.
var goQuotedName = regexp.MustCompile(`^"((?:[^"\\]|\\.)*)"\s*(.*)$`)

func TestEverySaveRefusalArrivesAsAQuotedNameThenAPhrase(t *testing.T) {
	const name = "a document whose name is long enough to be tempting to shorten.md"

	// Each case gets its own workspace: one of them deletes the document, and Go
	// iterates a map in a random order, so sharing one would fail by luck.
	cases := map[string]struct {
		phrase string
		run    func(t *testing.T, service *Service, path string, document Document) error
	}{
		"read-only": {"is read-only", func(t *testing.T, service *Service, path string, document Document) error {
			if err := os.Chmod(path, 0o444); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = os.Chmod(path, 0o644) })
			_, err := service.Save(path, "edited\n", document.Version, document.Identity)
			return err
		}},
		"conflict": {"changed on disk since it was opened", func(t *testing.T, service *Service, path string, document Document) error {
			if err := os.WriteFile(path, []byte("# someone else\n"), 0o644); err != nil {
				t.Fatal(err)
			}
			_, err := service.Save(path, "edited\n", document.Version, document.Identity)
			return err
		}},
		"missing": {"is no longer on disk", func(t *testing.T, service *Service, path string, document Document) error {
			if err := os.Remove(path); err != nil {
				t.Fatal(err)
			}
			_, err := service.Save(path, "edited\n", document.Version, document.Identity)
			return err
		}},
	}

	for label, test := range cases {
		t.Run(label, func(t *testing.T) {
			root := resolvedTempDir(t)
			path := filepath.Join(root, name)
			if err := os.WriteFile(path, []byte("# note\n"), 0o644); err != nil {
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

			refusal := test.run(t, service, path, document)
			if refusal == nil {
				t.Fatal("no refusal")
			}
			match := goQuotedName.FindStringSubmatch(refusal.Error())
			if match == nil {
				t.Fatalf("refusal does not start with a quoted name, so readGoQuotedName finds nothing: %v", refusal)
			}
			if match[1] != name {
				t.Errorf("quoted name %q is not the document's base name, so sameDocumentName fails: %v", match[1], refusal)
			}
			if !strings.HasPrefix(strings.ToLower(match[2]), test.phrase) {
				t.Errorf("the phrase after the name is %q, not %q", match[2], test.phrase)
			}
		})
	}
}
