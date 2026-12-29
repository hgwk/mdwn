package workspace

import (
	"slices"
	"testing"
)

// The attribute itself cannot be set from a test: the kernel takes the write
// and ignores it. What a save compares is what can be tested here; the conflict
// it caused was seen in the running app, on a file another app had written.
func TestWhichAppLastTouchedAFileIsNotAChangeToIt(t *testing.T) {
	got := comparedAttributeNames([]string{"com.example.reader", "com.apple.provenance", "com.apple.FinderInfo"})
	if want := []string{"com.apple.FinderInfo", "com.example.reader"}; !slices.Equal(got, want) {
		t.Fatalf("compared = %q, want %q", got, want)
	}
}
