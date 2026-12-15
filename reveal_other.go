//go:build !darwin && !windows

package main

import (
	"os/exec"
	"path/filepath"
)

// Linux file managers have no common way to select a file, so its folder
// opens instead.
func revealInFileManager(path string) error {
	return exec.Command("xdg-open", filepath.Dir(path)).Start()
}
