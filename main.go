package main

import (
	"embed"
	"log"
	"os"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	macoptions "github.com/wailsapp/wails/v2/pkg/options/mac"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	app := NewApp()
	if len(os.Args) > 1 {
		app.handleFileOpen(os.Args[1])
	}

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
