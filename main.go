package main

import (
	"embed"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/linux"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	app := NewApp()

	err := wails.Run(&options.App{
		Title:             "AGY Markdown Editor v0.11.1",
		Width:             1280,
		Height:            850,
		MinWidth:          900,
		MinHeight:         600,
		AssetServer: &assetserver.Options{
			Assets:  assets,
			Handler: app.AssetHandler(),
		},
		BackgroundColour: &options.RGBA{R: 24, G: 24, B: 27, A: 1}, // dark zinc theme
		OnStartup:        app.startup,
		OnShutdown:       app.shutdown,
		Menu:             nil, // Custom dark in-app menu bar used across Linux & Windows
		Bind: []interface{}{
			app,
		},
		Linux: &linux.Options{
			ProgramName: "agy-md-editor",
		},
		Windows: &windows.Options{
			WebviewIsTransparent: false,
			WindowIsTranslucent:  false,
			BackdropType:         windows.Mica,
		},
	})

	if err != nil {
		println("Error:", err.Error())
	}
}


