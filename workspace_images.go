package main

import (
	"encoding/base64"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// workspaceImagePrefix is where the editor asks for a picture a document embeds,
// followed by the picture's path relative to the workspace root.
const workspaceImagePrefix = "/workspace-image/"

// workspaceImages serves the pictures documents embed, so the editor can draw
// them in place. It is the asset server's fallback: only requests the bundled
// frontend does not answer reach it.
type workspaceImages struct{ app *App }

func (h workspaceImages) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet || !strings.HasPrefix(r.URL.Path, workspaceImagePrefix) {
		http.NotFound(w, r)
		return
	}
	relative, err := url.PathUnescape(strings.TrimPrefix(r.URL.EscapedPath(), workspaceImagePrefix))
	if err != nil || relative == "" {
		http.NotFound(w, r)
		return
	}
	h.app.workspaceMu.Lock()
	content, contentType, err := h.app.workspace.ReadImage(relative)
	h.app.workspaceMu.Unlock()
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", contentType)
	// A picture is drawn by an img element and nothing else: an SVG asked for
	// directly must not run its scripts in the app's origin.
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
	w.Header().Set("Cache-Control", "no-cache")
	_, _ = w.Write(content)
}

// SaveImage writes a picture pasted or dropped into a document beside it and
// returns the name the document should embed. The content arrives as base64,
// which is how the bridge carries bytes.
func (a *App) SaveImage(documentPath, extension, contentBase64 string) (string, error) {
	content, err := base64.StdEncoding.DecodeString(contentBase64)
	if err != nil {
		return "", err
	}
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.SaveImage(documentPath, extension, content, time.Now())
}
