package cli

import (
	"bytes"
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

const (
	shellTime = 10 * time.Second
	pathMark  = "mdwn-path:"
)

// shellPath asks the user's shell for the PATH a terminal has. An app opened
// from Finder is given only the system's own folders, and the rest is added by
// the shell's own files, so they have to be run to know.
func shellPath(shell, home string) ([]string, error) {
	if !filepath.IsAbs(shell) {
		shell = "/bin/zsh"
	}
	ctx, cancel := context.WithTimeout(context.Background(), shellTime)
	defer cancel()
	// Marked, because those files may print something of their own.
	asked := exec.CommandContext(ctx, shell, "-i", "-l", "-c", `printf '\n%s%s\n' `+pathMark+` "$PATH"`)
	asked.Dir = home
	asked.WaitDelay = time.Second // a program they left running may hold the output
	apart(asked)
	var printed bytes.Buffer
	asked.Stdout = &printed
	err := asked.Run()
	for _, line := range strings.Split(printed.String(), "\n") {
		if path, found := strings.CutPrefix(line, pathMark); found {
			return filepath.SplitList(strings.TrimSpace(path)), nil
		}
	}
	if ctx.Err() != nil {
		return nil, errors.New("the shell took too long to answer")
	}
	return nil, errors.Join(errors.New("the shell did not say its PATH"), err)
}

// firstCommand is the mdwn a terminal with this PATH would run, or "".
func firstCommand(path []string) string {
	for _, folder := range path {
		candidate := filepath.Join(folder, "mdwn")
		if info, err := os.Stat(candidate); filepath.IsAbs(folder) && err == nil && info.Mode().IsRegular() && info.Mode().Perm()&0o111 != 0 {
			return candidate
		}
	}
	return ""
}
