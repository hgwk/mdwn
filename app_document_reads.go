package main

import (
	"path/filepath"

	"MDWN/internal/workspace"
)

// changesMade is what this app did to the workspace, for a read to find out
// what happened while it went on. workspaceMu guards it.
type changesMade struct {
	count int
	// entries is the change that last moved or removed one, or opened another
	// folder; saves, the one that last saved a document, by its path.
	entries int
	saves   map[string]int
}

func (c *changesMade) entry() {
	c.count++
	c.entries = c.count
}

func (c *changesMade) save(path string) {
	c.count++
	if c.saves == nil {
		c.saves = map[string]int{}
	}
	c.saves[filepath.Clean(path)] = c.count
}

func (c *changesMade) since(count int, path string) bool {
	return c.entries > count || c.saves[filepath.Clean(path)] > count
}

// Replaced in tests.
var readDocument = (*workspace.Service).Read

func (a *App) ReadDocument(path string) (workspace.Document, error) {
	return a.readUnlocked(path, func(service *workspace.Service) (workspace.Document, error) {
		return readDocument(service, path)
	})
}

// ReadExternalFile maps a Finder path through the already-active workspace,
// including a real path for a workspace opened through an alias. The captured
// identity prevents a same-name replacement from being opened by mistake.
func (a *App) ReadExternalFile(path, expectedDocumentIdentity string) (workspace.Document, error) {
	return a.readUnlocked(path, func(service *workspace.Service) (workspace.Document, error) {
		return service.ReadExternalFile(path, "", expectedDocumentIdentity)
	})
}

// overtakenReads is how often a read may be overtaken before it has the lock to
// itself, so that one on a slow drive ends while its document is typed in.
const overtakenReads = 3

// readUnlocked reads without workspaceMu: a document can take minutes to come
// down from the cloud, and no save may wait for that. The answer is still one
// the lock would have given: when the document was saved or moved meanwhile, what
// was read is from before that, and it is read again. The window would take it
// for another program's change.
func (a *App) readUnlocked(
	path string, read func(*workspace.Service) (workspace.Document, error),
) (workspace.Document, error) {
	for range overtakenReads {
		a.workspaceMu.Lock()
		reader, before := a.workspace.Reader(), a.changes.count
		a.workspaceMu.Unlock()
		document, err := read(reader)
		if err == nil {
			path = document.Path // as saves name it, whatever was asked for
		}
		a.workspaceMu.Lock()
		overtaken := a.changes.since(before, path)
		a.workspaceMu.Unlock()
		if !overtaken {
			return document, err
		}
	}
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	return read(a.workspace)
}
