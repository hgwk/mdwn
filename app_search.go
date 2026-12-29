package main

import (
	"time"

	"MDWN/internal/workspace"
)

// searchPatience is how long a search may go on in all. One of 50,000 documents
// was measured to take a second or so; past this the reader is told it did not finish.
var searchPatience = 5 * time.Second

var continueSearch = (*workspace.Service).ContinueSearch // replaced in tests

// SearchWorkspace reads without the workspace lock, so a drive that is slow to
// answer holds up the search and no save. It stops for the
// next search asked for, whose words are the ones in the field by then.
func (a *App) SearchWorkspace(query string, options workspace.SearchOptions) (workspace.SearchResult, error) {
	turn := a.searches.Add(1)
	deadline := time.Now().Add(searchPatience)
	a.workspaceMu.Lock()
	search := a.workspace.StartSearch(query, options)
	a.workspaceMu.Unlock()
	for done := false; !done && a.searches.Load() == turn && time.Now().Before(deadline); {
		var err error
		done, err = continueSearch(a.workspaceReader(), search)
		if err != nil {
			return search.Result(), err
		}
	}
	return search.Result(), nil
}

func (a *App) workspaceReader() *workspace.Service {
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return a.workspace.Reader()
}
