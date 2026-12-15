package main

import "os/exec"

func revealInFileManager(path string) error {
	return exec.Command("explorer", "/select,", path).Start()
}
