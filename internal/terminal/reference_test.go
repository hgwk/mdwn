package terminal

import (
	"testing"

	"golang.org/x/text/unicode/norm"
)

func TestAReferenceIsWrittenTheWayAnAgentReadsIt(t *testing.T) {
	// Each of these forms was given to Claude Code 2.1.358, which attached the
	// lines named; ":2-3" and single quotes attached nothing.
	for _, each := range []struct {
		name        string
		path        string
		first, last int
		want        string
	}{
		{"the whole document", "/w/note.md", 0, 0, "@/w/note.md"},
		{"some lines", "/w/note.md", 12, 20, "@/w/note.md#L12-20"},
		{"one line", "/w/note.md", 4, 4, "@/w/note.md#L4"},
		{"a space", "/w/my notes/a.md", 2, 3, `@"/w/my notes/a.md#L2-3"`},
		{"what a shell would read", "/w/o'h(1),b.md", 0, 0, `@"/w/o'h(1),b.md"`},
		{"what would end a command", "/w/a;b&c|d.md", 2, 3, `@"/w/a;b&c|d.md#L2-3"`},
		{"what a shell would look up", "/w/a*[b]{c}<d>?.md", 0, 0, `@"/w/a*[b]{c}<d>?.md"`},
		{"what means nothing to one", "/w/A-1_b+c,d=e@f%g:h~.md", 0, 0, "@/w/A-1_b+c,d=e@f%g:h~.md"},
		{"Korean and a semicolon", "/w/한글;초안.md", 0, 0, `@"/w/한글;초안.md"`},
		{"Korean, decomposed", norm.NFD.String("/w/회의.md"), 2, 3, "@/w/회의.md#L2-3"},
		// Everything after "#" is read as the lines, so there is no @ form.
		{"a number sign", "/w/a#2.md", 2, 3, "/w/a#2.md lines 2-3"},
		{"a number sign, one line", "/w/a #2.md", 5, 5, `"/w/a #2.md" line 5`},
		{"a number sign and a semicolon", "/w/a;#2.md", 0, 0, `"/w/a;#2.md"`},
		{"a quotation mark", `/w/a "b".md`, 0, 0, `/w/a "b".md`},
	} {
		got, err := Reference(each.path, each.first, each.last)
		if err != nil || got != each.want {
			t.Errorf("%s: got %q, %v, want %q", each.name, got, err, each.want)
		}
	}
}

func TestANameThatCouldRunSomethingHasNoReference(t *testing.T) {
	for _, path := range []string{
		"/w/a\nrm -rf x.md", "/w/a\rb.md", "/w/a\x1b[201~b.md", "/w/a\tb.md", "/w/a\x03.md", "/w/a\x7f.md",
		"/w/a\u0085b.md", "/w/a\u2028b.md", "/w/a\u2029b.md", "/w/a\xffb.md", "/w/a\x00b.md",
	} {
		if got, err := Reference(path, 0, 0); err == nil {
			t.Errorf("%q became %q", path, got)
		}
	}
}

// Typed into a shell by mistake, these run what they hold, in double quotes too.
func TestANameThatAShellWouldRunHasNoReference(t *testing.T) {
	for _, path := range []string{"/w/$(touch x).md", "/w/`id`.md", "/w/a b $(id)/c.md"} {
		if got, err := Reference(path, 0, 0); err == nil {
			t.Errorf("%q became %q", path, got)
		}
	}
	if _, err := Reference("/w/cost $5 (a).md", 0, 0); err != nil {
		t.Error(err)
	}
}

func TestOnlyAnAbsolutePathAndRealLinesHaveAReference(t *testing.T) {
	if got, err := Reference("note.md", 0, 0); err == nil {
		t.Errorf("a relative path became %q", got)
	}
	for _, lines := range [][2]int{{3, 2}, {0, 2}, {-1, -1}, {2, 0}} {
		if got, err := Reference("/w/a.md", lines[0], lines[1]); err == nil {
			t.Errorf("lines %v became %q", lines, got)
		}
	}
}

func TestANoteGoesAfterTheReferenceOnOneLine(t *testing.T) {
	for note, want := range map[string]string{
		"":                         "@/w/a.md#L2",
		"  \n ":                    "@/w/a.md#L2",
		"shorten this":             "@/w/a.md#L2 shorten this",
		"first\r\nsecond\u2028\tx": "@/w/a.md#L2 first second x",
	} {
		if got := WithNote("@/w/a.md#L2", note); got != want {
			t.Errorf("WithNote(%q) = %q, want %q", note, got, want)
		}
	}
	if typeable(WithNote("@/w/a.md", "a\x1b[2Jb")) == nil {
		t.Error("an escape character in a note was taken")
	}
}
