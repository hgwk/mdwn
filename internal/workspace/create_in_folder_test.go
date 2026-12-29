package workspace

import (
	"os"
	"path/filepath"
	"testing"

	"golang.org/x/text/unicode/norm"
)

func TestCreateInAFolder(t *testing.T) {
	root := resolvedTempDir(t)
	decomposed := norm.NFD.String("회의")
	mustWrite(t, filepath.Join(root, "Notes", "old.md"), "")
	mustWrite(t, filepath.Join(root, decomposed, "old.md"), "")
	mustWrite(t, filepath.Join(root, "file.md"), "")
	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	_, err := os.Lstat(filepath.Join(root, "notes"))
	ignoresCase := err == nil
	for typed, want := range map[string]string{
		"Notes/today":        "Notes/today.md",
		"new/deep / er.md":   "new/deep/er.md",
		"회의/기록":              decomposed + "/기록.md",
		"notes/other casing": "Notes/other casing.md",
	} {
		if !ignoresCase && typed != "Notes/today" && typed != "new/deep / er.md" {
			continue
		}
		result, err := service.Create(root, typed)
		if err != nil || result.Warning != "" || !result.Applied {
			t.Errorf("%q: %v %q", typed, err, result.Warning)
			continue
		}
		if want = filepath.Join(root, filepath.FromSlash(want)); result.Document.Path != want {
			t.Errorf("%q became %q, want %q", typed, result.Document.Path, want)
		}
	}
	for typed, want := range map[string]string{
		"nope/":          "choose a name",
		"/nope/a":        "choose a name",
		"nope/../a":      "a name cannot begin with a dot",
		"nope/.a":        "a name cannot begin with a dot",
		"Notes/today.md": `"today.md" already exists`,
	} {
		if _, err := service.Create(root, typed); err == nil || err.Error() != want {
			t.Errorf("%q: %v, want %s", typed, err, want)
		}
	}
	if _, err := os.Lstat(filepath.Join(root, "nope")); err == nil {
		t.Error("a folder was made for a name that was refused")
	}
	if _, err := service.Create(root, "file.md/a"); err == nil {
		t.Error("a document was made inside a document")
	} else {
		t.Log(err)
	}
	outside := t.TempDir()
	if err := os.Symlink(outside, filepath.Join(root, "link")); err == nil {
		if _, err := service.Create(root, "link/a"); err == nil {
			t.Error("a link was followed")
		}
	}
}
