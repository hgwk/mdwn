package main

import "MDWN/internal/terminal"

// AgentReference names an entry of the open workspace, and lines of it when they
// are not 0, the way an agent reads one in a prompt.
func (a *App) AgentReference(path string, first, last int) (string, error) {
	a.workspaceMu.Lock()
	resolved, err := a.workspace.RevealablePath(path)
	a.workspaceMu.Unlock()
	if err != nil {
		return "", err
	}
	return terminal.Reference(resolved, first, last)
}

// TerminalPanes lists the rex and tmux panes open now. Asked only when the
// reader has asked to send something to one.
func (a *App) TerminalPanes() []terminal.Pane {
	return terminal.Find().List()
}

// SendReference types a reference on a pane's input line, with what the reader
// wrote to go with it, and does not press Enter.
func (a *App) SendReference(program, pane, path string, first, last int, note string) error {
	reference, err := a.AgentReference(path, first, last)
	if err != nil {
		return err
	}
	return terminal.Find().Type(program, pane, terminal.WithNote(reference, note))
}
