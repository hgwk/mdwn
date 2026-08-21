package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func mustWrite(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func currentIdentity(t *testing.T, service *Service, path string) string {
	t.Helper()
	resolved, err := service.resolveWithinRoot(path)
	if err != nil {
		t.Fatal(err)
	}
	inspected, err := service.inspectResolvedEntry(resolved)
	if err != nil {
		t.Fatal(err)
	}
	return inspected.identity
}
