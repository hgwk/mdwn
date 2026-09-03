package workspace

import (
	"errors"
	"strings"
	"testing"
)

// AppKit writes the sentence for a Trash refusal, and it embeds the file's name
// at whatever length that name is. Every refusal MDWN composes itself bounds the
// name at 48 characters; this is the one that does not compose its own text, and
// it slipped past that bound. Measured in the running app on a 201 character
// name, trashing it from a folder with no write permission: the strip carried
// 282 characters, with the reason at the end of them.
func TestTrashRefusalShortensTheNameAppKitWrote(t *testing.T) {
	long := strings.Repeat("long-name-segment-", 11) + ".md"
	appKit := errors.New("“" + long + "” couldn’t be moved to the trash because you don’t have permission to access it.")

	shortened := shortenNameInside(appKit, long)

	if strings.Contains(shortened.Error(), long) {
		t.Fatalf("the name is still there whole: %.80s", shortened.Error())
	}
	if !strings.Contains(shortened.Error(), "…") {
		t.Fatalf("nothing marks where the name was cut: %v", shortened)
	}
	if !strings.Contains(shortened.Error(), "permission to access it") {
		t.Fatalf("the reason did not survive: %v", shortened)
	}
}

func TestTrashRefusalLeavesAShortNameAlone(t *testing.T) {
	appKit := errors.New("“notes.md” couldn’t be moved to the trash because you don’t have permission to access it.")

	if shortenNameInside(appKit, "notes.md").Error() != appKit.Error() {
		t.Fatalf("a name that fits was rewritten: %v", shortenNameInside(appKit, "notes.md"))
	}
}

// A sentence that never mentions the name - another platform's wording, or the
// fallback strings in trash_darwin.go - is left exactly as it is.
func TestTrashRefusalLeavesASentenceWithoutTheNameAlone(t *testing.T) {
	plain := errors.New("the system Trash rejected the item")

	if shortenNameInside(plain, strings.Repeat("x", 80)).Error() != plain.Error() {
		t.Fatal("a sentence with no name in it was rewritten")
	}
}
