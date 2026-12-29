package control

import (
	"fmt"
	"math/rand"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestChangesAreCountedInTheTextAsItIsNow(t *testing.T) {
	for _, each := range []struct {
		before, after string
		want          []LineChange
	}{
		{"a\nb\n", "a\nb\n", []LineChange{}},
		{"", "", []LineChange{}},
		{"", "a\n", []LineChange{{1, 1, 0}}},
		{"a\nb\nc\n", "a\nX\nc\n", []LineChange{{2, 1, 1}}},
		{"a\nb\nc\n", "a\nc\n", []LineChange{{2, 0, 1}}},
		{"a\nb\n", "a\n", []LineChange{{2, 0, 1}}},
		{"a\n", "a", []LineChange{{1, 1, 1}}},
		{"a\r\nb\r\n", "a\nb\n", []LineChange{{1, 2, 2}}},
		{"# T\n\none\n\ntwo\n\nthree\n", "# T\n\nnew\n\none\n\nthree!\n", []LineChange{{3, 2, 0}, {7, 1, 3}}},
	} {
		if got := Changes(each.before, each.after); !reflect.DeepEqual(got, each.want) {
			t.Errorf("%q to %q: %v, want %v", each.before, each.after, got, each.want)
		}
	}
}

// Putting the lines now in each place back into the earlier text gives the
// later one, whatever the two are.
func TestChangesAreAllOfThem(t *testing.T) {
	random := rand.New(rand.NewSource(1))
	text := func() string {
		var lines strings.Builder
		for range random.Intn(14) {
			fmt.Fprintf(&lines, "%c\n", 'a'+rune(random.Intn(9)))
		}
		return lines.String()
	}
	for range 20000 {
		before, after := text(), text()
		a, b := splitLines(before), splitLines(after)
		var built []string
		atA := 0
		for _, change := range Changes(before, after) {
			same := change.Line - 1 - len(built)
			if same < 0 || atA+same+change.Removed > len(a) {
				t.Fatalf("%q to %q: %v", before, after, Changes(before, after))
			}
			built = append(built, a[atA:atA+same]...)
			built = append(built, b[change.Line-1:change.Line-1+change.Lines]...)
			atA += same + change.Removed
		}
		if built = append(built, a[atA:]...); strings.Join(built, "") != after {
			t.Fatalf("%q to %q: %v", before, after, Changes(before, after))
		}
	}
}

func TestChangesInALargeDocumentAreQuick(t *testing.T) {
	lines := make([]string, 200_000)
	for index := range lines {
		lines[index] = fmt.Sprintf("line %d\n", index)
	}
	before := strings.Join(lines, "")
	for index := 0; index < len(lines); index += 100 {
		lines[index] = "changed\n"
	}
	began := time.Now()
	if got := Changes(before, strings.Join(lines, "")); len(got) != 2000 || time.Since(began) > 5*time.Second {
		t.Fatalf("%d changes in %v", len(got), time.Since(began))
	}
}
