package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// MDWN's own absolute paths are not something the reader asked to see, and a
// bare "file exists" does not say which name clashed.
func TestEntryOperationsReportNamesNotPaths(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(root, "notes"), 0o755); err != nil {
		t.Fatal(err)
	}
	missing := filepath.Join(root, "missing.md")

	cases := map[string]struct {
		run  func() error
		want string
	}{
		"duplicate folder": {
			run:  func() error { _, err := service.CreateFolder(root, "notes"); return err },
			want: `"notes" already exists`,
		},
		"duplicate a document that is gone": {
			run:  func() error { _, err := service.Duplicate(missing, ""); return err },
			want: `"missing.md" is no longer in this workspace`,
		},
		"inspect a document that is gone": {
			run:  func() error { _, err := service.InspectEntry(missing, "missing"); return err },
			want: `"missing.md" is no longer in this workspace`,
		},
		"trash a document that is gone": {
			run:  func() error { _, err := service.Trash(missing, "untrusted"); return err },
			want: `"missing.md" is no longer in this workspace`,
		},
	}

	for name, test := range cases {
		err := test.run()
		if err == nil {
			t.Errorf("%s: expected a refusal", name)
			continue
		}
		if strings.Contains(err.Error(), root) {
			t.Errorf("%s: leaks an absolute path: %v", name, err)
			continue
		}
		if err.Error() != test.want {
			t.Errorf("%s: got %q, want %q", name, err.Error(), test.want)
		}
	}
}

func TestCreateFolderRefusesAnUnwritableParentPlainly(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(root, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(root, 0o755) })

	_, err := service.CreateFolder(root, "denied")

	if err == nil {
		t.Fatal("expected a refusal")
	}
	if err.Error() != `"denied" cannot be created here with the current permissions. Allow changing this folder, then try again` {
		t.Fatalf("got %q", err.Error())
	}
}

func TestDuplicateRefusesAnUnwritableFolderPlainly(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("# Note\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(root, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(root, 0o755) })

	identity := currentIdentity(t, service, path)
	_, err := service.Duplicate(path, identity)

	if err == nil {
		t.Fatal("expected a refusal")
	}
	if strings.Contains(err.Error(), root) {
		t.Fatalf("leaks an absolute path: %v", err)
	}
	if err.Error() != `"note copy.md" cannot be created here with the current permissions. Allow changing this folder, then try again` {
		t.Fatalf("got %q", err.Error())
	}
}
