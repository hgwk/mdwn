package main

import "MDWN/internal/recovery"

// These do not take workspaceMu: a copy is written because saving is not
// working, and must neither wait for a save nor hold one up.

// KeepRecoveryCopy writes an edit whose save was stopped to its copy, or to a
// new one when id is empty, and returns the copy's id.
func (a *App) KeepRecoveryCopy(id string, edit recovery.Edit) (string, error) {
	return a.recovery.Keep(id, edit)
}

func (a *App) RemoveRecoveryCopy(id string) error {
	return a.recovery.Remove(id)
}

func (a *App) RecoveryCopies() (recovery.Listing, error) {
	return a.recovery.List()
}

func (a *App) RecoveryOriginal(id string) (recovery.Original, error) {
	return a.recovery.Original(id)
}
