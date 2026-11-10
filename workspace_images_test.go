package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"MDWN/internal/workspace"
)

func TestWorkspaceImagesServesAPictureByItsPathInTheWorkspace(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "a b.png"), []byte("png"), 0o644); err != nil {
		t.Fatal(err)
	}
	app := &App{workspace: workspace.NewService()}
	if _, err := app.workspace.Open(root); err != nil {
		t.Fatal(err)
	}
	handler := workspaceImages{app: app}

	served := httptest.NewRecorder()
	handler.ServeHTTP(served, httptest.NewRequest(http.MethodGet, "/workspace-image/a%20b.png", nil))
	if served.Code != http.StatusOK || served.Body.String() != "png" || served.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("got %d %q %q", served.Code, served.Body.String(), served.Header().Get("Content-Type"))
	}

	refused := httptest.NewRecorder()
	handler.ServeHTTP(refused, httptest.NewRequest(http.MethodGet, "/workspace-image/..%2F..%2Fetc%2Fpasswd.png", nil))
	if refused.Code != http.StatusNotFound {
		t.Fatalf("an escaping path was answered with %d", refused.Code)
	}
}
