package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The refusal names both numbers, so they have to differ: rounded to whole
// megabytes, every file between 64.0 and 64.5 MiB was refused with "it is 64 MB
// and the limit is 64 MB", which reads as a contradiction - and a file just over
// the limit is exactly the one a reader meets it with.
func TestTooLargeRefusalDoesNotSayTheSizeIsTheLimit(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "just-over.md")
	file, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	// A third of a megabyte past the limit: the smallest kind of overshoot, and
	// the one whole megabytes cannot show.
	if err = file.Truncate(MaxDocumentBytes + 350_000); err != nil {
		t.Fatal(err)
	}
	if err = file.Close(); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err = service.Open(root); err != nil {
		t.Fatal(err)
	}

	_, err = service.Read(path)
	if err == nil {
		t.Fatal("expected a file past the limit to be refused")
	}
	said := err.Error()
	if !strings.Contains(said, "larger than MDWN can open") {
		t.Fatalf("not the refusal being tested: %v", err)
	}
	size, limit := strings.Index(said, "it is "), strings.Index(said, "the limit is ")
	if size < 0 || limit < 0 {
		t.Fatalf("the refusal no longer names both numbers: %v", err)
	}
	if said[size+len("it is "):limit] == said[limit+len("the limit is "):]+" and " {
		t.Fatalf("the size reads the same as the limit: %v", err)
	}
	if strings.Contains(said, "it is 64 MB and the limit is 64 MB") {
		t.Fatalf("a file over the limit is reported as being the limit: %v", err)
	}
}

func TestSizesReadWithoutNeedlessDecimals(t *testing.T) {
	for size, want := range map[int64]string{
		MaxDocumentBytes:           "64 MB",
		2 * 1024 * 1024:            "2 MB",
		MaxDocumentBytes + 350_000: "64.3 MB",
	} {
		if got := megabytes(size); got != want {
			t.Errorf("megabytes(%d) = %q, wanted %q", size, got, want)
		}
	}
}
