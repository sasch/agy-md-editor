package main

import (
	"embed"

	"github.com/sasch/agy-md-editor/internal/config"
	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/linux"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	cfg, _ := config.LoadConfig()
	initWidth, initHeight, startState := initialWindowOptions(cfg)
	app := NewAppWithConfig(cfg)

	err := wails.Run(&options.App{
		Title:            "AGY Markdown Editor v0.12.0",
		Width:            initWidth,
		Height:           initHeight,
		MinWidth:         MinWindowWidth,
		MinHeight:        MinWindowHeight,
		WindowStartState: startState,
		AssetServer: &assetserver.Options{
			Assets:  assets,
			Handler: app.AssetHandler(),
		},
		BackgroundColour: &options.RGBA{R: 24, G: 24, B: 27, A: 1}, // dark zinc theme
		OnStartup:        app.startup,
		OnDomReady:       app.domReady,
		OnBeforeClose:    app.beforeClose,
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


