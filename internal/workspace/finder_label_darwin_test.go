//go:build darwin

package workspace

import (
	"os"
	"testing"
)

func TestFinderLabelRoundTrip(t *testing.T) {
	folder := t.TempDir()
	if err := writeFinderLabel(folder, 4); err != nil {
		t.Fatal(err)
	}
	if label := finderLabel(folder); label != 4 {
		t.Fatalf("expected Finder label 4, got %d", label)
	}
	file, err := os.Open(folder)
	if err != nil {
		t.Fatal(err)
	}
	if label := finderLabelFromFile(file); label != 4 {
		file.Close()
		t.Fatalf("handle label = %d, want 4", label)
	}
	_ = file.Close()
	if err := writeFinderLabel(folder, 0); err != nil {
		t.Fatal(err)
	}
}
