package main

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"MDWN/internal/workspace"
)

// expectSaveWhile saves a document while something else is still being read, as
// it is for a minute from a drive that is asleep or a document in the cloud.
func expectSaveWhile(t *testing.T, app *App, reading <-chan struct{}, what string) {
	t.Helper()
	select {
	case <-reading:
	case <-time.After(5 * time.Second):
		t.Fatalf("%s was never read", what)
	}
	path := filepath.Join(app.workspace.Reader().Root(), "00.md")
	saved := make(chan error, 1)
	go func() {
		document, err := app.ReadDocument(path)
		if err == nil {
			_, err = app.SaveDocument(path, "typed\n", document.Version, document.Identity)
		}
		saved <- err
	}()
	select {
	case err := <-saved:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(5 * time.Second):
		t.Fatalf("a save waited for %s", what)
	}
}

func TestASaveDoesNotWaitForAPicture(t *testing.T) {
	app := searchedApp(t)
	reading, let := make(chan struct{}), make(chan struct{})
	readWorkspaceImage = func(*workspace.Service, string) ([]byte, string, error) {
		close(reading)
		<-let
		return []byte("picture"), "image/png", nil
	}
	drawn := make(chan int, 1)
	t.Cleanup(func() { readWorkspaceImage = (*workspace.Service).ReadImage })
	go func() {
		answer := httptest.NewRecorder()
		workspaceImages{app}.ServeHTTP(answer, httptest.NewRequest(http.MethodGet, workspaceImagePrefix+"a.png", nil))
		drawn <- answer.Code
	}()

	expectSaveWhile(t, app, reading, "a picture")

	close(let)
	if code := <-drawn; code != http.StatusOK {
		t.Fatalf("the picture was answered %d", code)
	}
}

func TestASaveDoesNotWaitForASearch(t *testing.T) {
	app := searchedApp(t)
	reading, let := make(chan struct{}), make(chan struct{})
	continueSearch = func(service *workspace.Service, search *workspace.Search) (bool, error) {
		close(reading)
		<-let
		return service.ContinueSearch(search)
	}
	t.Cleanup(func() { continueSearch = (*workspace.Service).ContinueSearch })
	found := make(chan workspace.SearchResult, 1)
	go func() {
		result, _ := app.SearchWorkspace("plan", workspace.SearchOptions{})
		found <- result
	}()

	expectSaveWhile(t, app, reading, "a search")

	close(let)
	if result := <-found; len(result.Matches) != 39 {
		t.Fatalf("found %d, want every document but the one saved over", len(result.Matches))
	}
}
