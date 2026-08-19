//go:build darwin

package workspace

import "testing"

func TestFinderLabelRoundTrip(t *testing.T) {
	folder := t.TempDir()
	if err := writeFinderLabel(folder, 4); err != nil {
		t.Fatal(err)
	}
	if label := finderLabel(folder); label != 4 {
		t.Fatalf("expected Finder label 4, got %d", label)
	}
	if err := writeFinderLabel(folder, 0); err != nil {
		t.Fatal(err)
	}
}
