package main

// RevealEntry shows a workspace entry in the system's file manager - selected
// in Finder on a Mac. Only an entry inside the open workspace.
func (a *App) RevealEntry(path string) error {
	a.workspaceMu.Lock()
	resolved, err := a.workspace.RevealablePath(path)
	a.workspaceMu.Unlock()
	if err != nil {
		return err
	}
	return revealInFileManager(resolved)
}
