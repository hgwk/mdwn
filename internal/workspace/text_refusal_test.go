package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestRefusingAFileThatIsNotTextSaysWhatCanBeDone(t *testing.T) {
	const saveAgain = "Save it as UTF-8 in another editor, then try again"
	for name, test := range map[string]struct{ data, advice string }{
		"cp949.md":     {"# \xc8\xb8\xc0\xc7\xb7\xcf\n", "without changing the file. " + saveAgain},
		"utf16le.md":   {"\xff\xfe#\x00 \x00\x8c\xd6", "It is UTF-16. " + saveAgain},
		"utf16be.md":   {"\xfe\xff\x00#\x00 \xd6\x8c", "It is UTF-16. " + saveAgain},
		"picture.md":   {"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR", "Open it in the app it was made with"},
		"brokenend.md": {"text \xed\x95", "without changing the file. " + saveAgain},
	} {
		t.Run(name, func(t *testing.T) {
			root := resolvedTempDir(t)
			path := filepath.Join(root, name)
			mustWrite(t, path, test.data)
			service := NewService()
			if _, err := service.Open(root); err != nil {
				t.Fatal(err)
			}
			_, readErr := service.Read(path)
			_, duplicateErr := service.Duplicate(path, currentIdentity(t, service, path))
			for _, err := range []error{readErr, duplicateErr} {
				if !errors.Is(err, ErrNotUTF8) || !strings.HasSuffix(err.Error(), test.advice) {
					t.Fatalf("got %v, want it to end in %q", err, test.advice)
				}
			}
			if kept, err := os.ReadFile(path); err != nil || string(kept) != test.data {
				t.Fatalf("the file changed: %q %v", kept, err)
			}
		})
	}
}
