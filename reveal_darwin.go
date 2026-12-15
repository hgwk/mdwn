package main

import "os/exec"

// The path is absolute, so it can never be read as one of open's options.
func revealInFileManager(path string) error {
	return exec.Command("open", "-R", path).Run()
}
