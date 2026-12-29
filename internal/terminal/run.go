package terminal

import (
	"context"
	"errors"
	"fmt"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// run gives up when the context ends, and does not wait for a child that still
// holds the output open.
func run(ctx context.Context, program string, arguments ...string) (string, error) {
	if program == "" {
		return "", errors.New("the program was not found")
	}
	command := exec.CommandContext(ctx, program, arguments...)
	command.WaitDelay = 100 * time.Millisecond
	var output, complaint strings.Builder
	command.Stdout, command.Stderr = &output, &complaint
	err := command.Run()
	if ctx.Err() != nil {
		return "", ctx.Err()
	}
	if err != nil {
		name := filepath.Base(program)
		if said, _, _ := strings.Cut(strings.TrimSpace(complaint.String()), "\n"); said != "" {
			return "", fmt.Errorf("%s: %s", name, strings.TrimPrefix(said, "Error: "))
		}
		return "", fmt.Errorf("%s: %w", name, err)
	}
	return output.String(), nil
}
