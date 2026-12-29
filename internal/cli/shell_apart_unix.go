//go:build !windows

package cli

import (
	"os/exec"
	"syscall"
)

// apart runs a command with no terminal to take over, and ends what it started
// along with it.
func apart(command *exec.Cmd) {
	command.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	command.Cancel = func() error { return syscall.Kill(-command.Process.Pid, syscall.SIGKILL) }
}
