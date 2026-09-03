package workspace

import "testing"

// One sentence covered five conditions: empty, ".", "..", any dot-prefixed name,
// and a name carrying a path separator. Measured in the running app by typing
// four different mistakes into New document - "notes/todo.md", ".env", "a/b" and
// "..md" - and getting the identical "name must be one visible file or folder
// name" for each, beside the field, with nothing to say which rule was broken.
//
// A reader typing "notes/todo.md" wants a document in a subfolder and needs to
// know the folder is chosen separately. A reader typing ".env" has run into a
// policy this app documents in Settings. The move guard next door already
// insists on this distinction for its own two mistakes: "Two different
// mistakes, and the reader made one of them."
func TestNameRefusalsSayWhichRuleWasBroken(t *testing.T) {
	for _, testCase := range []struct{ label, requested, want string }{
		{"nothing typed", "   ", "choose a name"},
		{"a dot name", ".env", "a name cannot begin with a dot"},
		{"the parent directory", "..", "a name cannot begin with a dot"},
		{"a path, not a name", "notes/todo.md", "a name cannot contain a path separator"},
	} {
		t.Run(testCase.label, func(t *testing.T) {
			_, err := validName(testCase.requested)
			if err == nil || err.Error() != testCase.want {
				t.Fatalf("for %q wanted %q, got %v", testCase.requested, testCase.want, err)
			}
		})
	}
}

func TestAnOrdinaryNameIsAccepted(t *testing.T) {
	name, err := validName("  notes.md  ")
	if err != nil || name != "notes.md" {
		t.Fatalf("wanted the trimmed name, got %q %v", name, err)
	}
}
