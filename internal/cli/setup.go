package cli

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// Setup is what the app can put on this computer for the terminal and for AI
// agents, as it is now. Reading it changes nothing.
type Setup struct {
	Command Place `json:"command"`
	// Binary is where the command leads, or would.
	Binary string `json:"binary"`
	// LeadsTo is where a link that is there now leads.
	LeadsTo string `json:"leadsTo"`
	Warning string `json:"warning"`
	// Guide is the places of "mdwn skill", by the same code.
	Guide []Place `json:"guide"`
}

// Installer sets the command and the agents' guide up from the app's window.
type Installer struct {
	home, binary, shell string
}

// NewInstaller is for the app that is running.
func NewInstaller() (Installer, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return Installer{}, errors.New("the home folder is not known")
	}
	binary, err := os.Executable()
	if err == nil {
		binary, err = filepath.EvalSymlinks(binary)
	}
	return Installer{home: home, binary: binary, shell: os.Getenv("SHELL")}, err
}

func (i Installer) link() commandLink { return commandLink{home: i.home, binary: i.binary} }

func (i Installer) Look() Setup {
	link := i.link()
	state, leadsTo := link.state()
	return Setup{
		Command: Place{Name: "mdwn", Path: link.path(), State: state},
		Binary:  i.binary, LeadsTo: leadsTo, Warning: link.warning(),
		Guide: skillPlaces{home: i.home}.status(),
	}
}

func (i Installer) InstallCommand() error { return i.link().install() }
func (i Installer) ReplaceCommand() error { return i.link().replace() }
func (i Installer) RemoveCommand() error  { return i.link().remove() }

// SetUpGuide and RemoveGuide are "mdwn skill setup" and "mdwn skill remove".
func (i Installer) SetUpGuide() error  { return i.skill("setup") }
func (i Installer) RemoveGuide() error { return i.skill("remove") }

func (i Installer) skill(sub string) error {
	var out, refused bytes.Buffer
	if Run([]string{"skill", sub}, Environment{Stdout: &out, Stderr: &refused, Home: i.home}) == done {
		return nil
	}
	return errors.New(strings.TrimSpace(strings.ReplaceAll(refused.String(), "mdwn: ", "")))
}

// TerminalCommand is what typing mdwn in a new terminal does.
type TerminalCommand struct {
	// OnPath says whether the terminal looks in the command's folder at all.
	OnPath bool `json:"onPath"`
	// Runs is the mdwn it finds first, or "".
	Runs string `json:"runs"`
}

// InTerminal runs the user's shell, with its startup files, to know. Those can
// do anything, so it is asked only when the user presses for it.
func (i Installer) InTerminal() (TerminalCommand, error) {
	path, err := shellPath(i.shell, i.home)
	if err != nil {
		return TerminalCommand{}, err
	}
	for index, folder := range path {
		path[index] = filepath.Clean(folder)
	}
	return TerminalCommand{
		OnPath: slices.Contains(path, filepath.Dir(i.link().path())), Runs: firstCommand(path),
	}, nil
}
