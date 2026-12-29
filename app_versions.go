package main

import (
	"os"
	"time"

	"MDWN/internal/versions"
	"MDWN/internal/workspace"
)

// versionPatience is how long quitting waits for a version being kept.
const versionPatience = time.Second

// keepVersions has every save leave what it replaced to be gone back to. Not
// done by NewApp: the store is the system's, and a test's saves are not for it.
func (a *App) keepVersions() {
	a.versions = versions.NewKeeper()
	a.workspace.OnReplaced(a.versions.Replaced)
}

// PastVersions lists what a document held before, the latest first.
func (a *App) PastVersions(path string) ([]versions.Version, error) {
	document, err := a.workspaceReader().DocumentPath(path)
	if err != nil {
		return nil, err
	}
	return versions.List(document)
}

func (a *App) PastVersion(path, id string) (string, error) {
	document, err := a.workspaceReader().DocumentPath(path)
	if err != nil {
		return "", err
	}
	return versions.Read(document, id, workspace.MaxDocumentBytes)
}

// KeepVersion keeps what is on disk now, before an older text takes its place.
func (a *App) KeepVersion(path string) error {
	document, err := a.ReadDocument(path)
	if err != nil {
		return err
	}
	info, err := os.Stat(document.Path)
	if err != nil {
		return err
	}
	if a.versions == nil {
		return versions.ErrUnavailable
	}
	return a.versions.Keep(document.Path, []byte(document.Content), info.ModTime())
}
