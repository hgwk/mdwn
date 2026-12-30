package main

import (
	"embed"
	"encoding/json"
	"log"
	"os"
	"strings"

	"MDWN/internal/cli"
	"MDWN/internal/macshell"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	macoptions "github.com/wailsapp/wails/v2/pkg/options/mac"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed wails.json
var project []byte

// version is the one the app is built and shown with.
func version() string {
	var described struct {
		Info struct {
			ProductVersion string `json:"productVersion"`
		} `json:"info"`
	}
	_ = json.Unmarshal(project, &described)
	return described.Info.ProductVersion
}

// commandArguments are the arguments given by a person or a program. Finder
// used to add one of its own, a process number.
func commandArguments(arguments []string) []string {
	var given []string
	for _, argument := range arguments {
		if !strings.HasPrefix(argument, "-psn_") {
			given = append(given, argument)
		}
	}
	return given
}

func main() {
	// With arguments this is the mdwn command, and draws no window. A path is
	// opened by the app that is running, or one started for it.
	if arguments := commandArguments(os.Args[1:]); len(arguments) > 0 {
		os.Exit(cli.Run(arguments, cli.System(version())))
	}

	app := NewApp()
	app.keepVersions()

	macshell.Install(menuWords(macshell.Language()))
	err := wails.Run(&options.App{
		Title:     "MDWN",
		Width:     1280,
		Height:    820,
		MinWidth:  760,
		MinHeight: 520,
		AssetServer: &assetserver.Options{
			Assets: assets,
			// Pictures documents embed, drawn in place by the editor.
			Handler: workspaceImages{app: app},
		},
		BackgroundColour: &options.RGBA{R: 247, G: 246, B: 243, A: 1},
		OnStartup:        app.startup,
		OnBeforeClose:    app.beforeClose,
		Menu:             applicationMenu(app),
		Mac: &macoptions.Options{
			OnFileOpen: app.handleFileOpen,
			TitleBar:   macoptions.TitleBarHiddenInset(),
		},
		Bind: []interface{}{
			app,
		},
	})

	// The only report this app makes when it cannot start at all. println is a
	// debugging builtin with no guarantees, and returning normally left the exit
	// status at 0 - so a window that never appeared looked to everything outside
	// like a clean run. Launched from Finder stderr lands in the unified log,
	// where a timestamped line can be found; launched from a terminal it is
	// simply printed. Either way the status now says it failed.
	if err != nil {
		log.Fatalf("MDWN could not start: %v", err)
	}
}
