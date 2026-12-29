package workspace

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// BenchmarkSearchScansEveryDocument measures a query found nowhere, so every
// document is read: 2,000 documents of 5 KB spread over 40 folders, two deep.
func BenchmarkSearchScansEveryDocument(b *testing.B) {
	root, err := filepath.EvalSymlinks(b.TempDir())
	if err != nil {
		b.Fatal(err)
	}
	body := []byte(strings.Repeat("ordinary words on an ordinary line\n", 150))
	for folder := range 40 {
		dir := filepath.Join(root, fmt.Sprintf("area-%d", folder%8), fmt.Sprintf("topic-%d", folder))
		if err := os.MkdirAll(dir, 0o755); err != nil {
			b.Fatal(err)
		}
		for file := range 50 {
			if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("note-%d.md", file)), body, 0o644); err != nil {
				b.Fatal(err)
			}
		}
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		b.Fatal(err)
	}
	saved := searchBudget
	searchBudget = time.Minute
	b.Cleanup(func() { searchBudget = saved })
	b.ResetTimer()
	for range b.N {
		result, err := service.Search("absent-everywhere", SearchOptions{})
		if err != nil || !result.Complete {
			b.Fatal(err, result.Complete)
		}
	}
}
