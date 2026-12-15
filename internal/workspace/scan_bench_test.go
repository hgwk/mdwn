package workspace

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

// BenchmarkRefreshRescansTheFolder measures the rescan the app makes after a
// change on disk: 2,000 documents over 40 folders, two deep.
func BenchmarkRefreshRescansTheFolder(b *testing.B) {
	root, err := filepath.EvalSymlinks(b.TempDir())
	if err != nil {
		b.Fatal(err)
	}
	for folder := range 40 {
		dir := filepath.Join(root, fmt.Sprintf("area-%d", folder%8), fmt.Sprintf("topic-%d", folder))
		if err := os.MkdirAll(dir, 0o755); err != nil {
			b.Fatal(err)
		}
		for file := range 50 {
			if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("note-%d.md", file)), []byte("x\n"), 0o644); err != nil {
				b.Fatal(err)
			}
		}
	}
	service := NewService()
	if _, err := service.Open(root); err != nil {
		b.Fatal(err)
	}
	b.ResetTimer()
	for range b.N {
		if _, err := service.Refresh(); err != nil {
			b.Fatal(err)
		}
	}
}
