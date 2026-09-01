package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A refusal names one path component, never a path. The frontend shortens the
// names it finds in these sentences from the front, keeping the head, because a
// component's head is what identifies it - the shortener that keeps the tail is
// for workspace-relative labels instead. Quote a whole path here and the reader
// is shown leading folders and loses the filename.
func TestRefusalsNameAComponentAndNotAPath(t *testing.T) {
	build := func(t *testing.T) (*Service, string, string) {
		root := t.TempDir()
		nested := filepath.Join(root, "outer", "inner")
		if err := os.MkdirAll(nested, 0o755); err != nil {
			t.Fatal(err)
		}
		binary := filepath.Join(nested, "report.md")
		if err := os.WriteFile(binary, []byte{0xff, 0xfe, 0x00, 0x41}, 0o644); err != nil {
			t.Fatal(err)
		}
		service := NewService()
		if _, err := service.Open(root); err != nil {
			t.Fatal(err)
		}
		return service, binary, nested
	}

	cases := map[string]func(*testing.T, *Service, string, string) error{
		"read a file that is not UTF-8": func(_ *testing.T, s *Service, binary, _ string) error {
			_, err := s.Read(binary)
			return err
		},
		"read a document that is gone": func(_ *testing.T, s *Service, _, nested string) error {
			_, err := s.Read(filepath.Join(nested, "missing.md"))
			return err
		},
		"duplicate a file that is not UTF-8": func(t *testing.T, s *Service, binary, _ string) error {
			_, err := s.Duplicate(binary, currentIdentity(t, s, binary))
			return err
		},
		"rename with a stale identity": func(_ *testing.T, s *Service, binary, _ string) error {
			_, err := s.Rename(binary, "other.md", "stale")
			return err
		},
		"rename onto a name that is taken": func(t *testing.T, s *Service, binary, nested string) error {
			if err := os.WriteFile(filepath.Join(nested, "taken.md"), nil, 0o644); err != nil {
				t.Fatal(err)
			}
			_, err := s.Rename(binary, "taken.md", currentIdentity(t, s, binary))
			return err
		},
		"rename to a name the volume will not take": func(t *testing.T, s *Service, binary, _ string) error {
			_, err := s.Rename(binary, strings.Repeat("x", 300), currentIdentity(t, s, binary))
			return err
		},
		"trash with a stale identity": func(_ *testing.T, s *Service, binary, _ string) error {
			_, err := s.Trash(binary, "stale")
			return err
		},
		"move with a stale identity": func(_ *testing.T, s *Service, binary, nested string) error {
			_, err := s.Move(binary, nested, "stale", "")
			return err
		},
		"move a folder into itself": func(t *testing.T, s *Service, _, nested string) error {
			identity := currentIdentity(t, s, nested)
			_, err := s.Move(nested, nested, identity, identity)
			return err
		},
		"set an icon with a stale identity": func(_ *testing.T, s *Service, _, nested string) error {
			_, err := s.SetFolderEmojiIcon(nested, "📁", "stale")
			return err
		},
		"create a document with an impossible name": func(_ *testing.T, s *Service, _, nested string) error {
			_, err := s.Create(nested, strings.Repeat("y", 300))
			return err
		},
		"create a folder with an impossible name": func(_ *testing.T, s *Service, _, nested string) error {
			_, err := s.CreateFolder(nested, strings.Repeat("z", 300))
			return err
		},
	}

	// Not in the table: setting an icon on a document. The tree row offers that
	// action only when the entry is a folder, so "an icon can be set only on a
	// folder" is defence in depth rather than a sentence a reader meets - and it
	// names nothing, which is fine for a guard nobody reads and would fail the
	// check below.
	for label, act := range cases {
		t.Run(label, func(t *testing.T) {
			service, binary, nested := build(t)
			err := act(t, service, binary, nested)
			if err == nil {
				t.Fatal("expected a refusal, so there is a sentence to read")
			}
			quoted := quotedRuns(err.Error())
			if len(quoted) == 0 {
				t.Fatalf("refusal names nothing, so the reader cannot tell what it is about: %v", err)
			}
			for _, name := range quoted {
				if strings.ContainsRune(name, filepath.Separator) {
					t.Fatalf("refusal quotes a path rather than a component: %q in %v", name, err)
				}
			}
		})
	}
}

// quotedRuns pulls out what sits between double quotes, which is how %q writes a
// name. Good enough for a test: the names here never contain an escaped quote.
func quotedRuns(message string) []string {
	var found []string
	parts := strings.Split(message, `"`)
	for index := 1; index < len(parts); index += 2 {
		found = append(found, parts[index])
	}
	return found
}
