package main

import "MDWN/internal/cli"

// CommandSetup says whether the mdwn command and the agents' guide are on this
// computer. It only looks: Settings shows it before anything is pressed.
func (a *App) CommandSetup() (cli.Setup, error) {
	return withInstaller(func(cli.Installer) error { return nil })
}

func (a *App) InstallCommand() (cli.Setup, error) { return withInstaller(cli.Installer.InstallCommand) }
func (a *App) ReplaceCommand() (cli.Setup, error) { return withInstaller(cli.Installer.ReplaceCommand) }
func (a *App) RemoveCommand() (cli.Setup, error)  { return withInstaller(cli.Installer.RemoveCommand) }
func (a *App) SetUpAgentGuide() (cli.Setup, error) {
	return withInstaller(cli.Installer.SetUpGuide)
}
func (a *App) RemoveAgentGuide() (cli.Setup, error) {
	return withInstaller(cli.Installer.RemoveGuide)
}

// CommandInTerminal says what typing mdwn in a new terminal does.
func (a *App) CommandInTerminal() (cli.TerminalCommand, error) {
	installer, err := cli.NewInstaller()
	if err != nil {
		return cli.TerminalCommand{}, err
	}
	return installer.InTerminal()
}

// withInstaller does one thing and says how the computer is afterwards. What it
// refuses is the error, and the caller looks again.
func withInstaller(do func(cli.Installer) error) (cli.Setup, error) {
	installer, err := cli.NewInstaller()
	if err != nil {
		return cli.Setup{}, err
	}
	if err := do(installer); err != nil {
		return cli.Setup{}, err
	}
	return installer.Look(), nil
}
