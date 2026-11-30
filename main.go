package main

import (
	"embed"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/menu/keys"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/linux"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	app := NewApp()

	// Native OS Application Menu
	appMenu := menu.NewMenu()

	fileMenu := appMenu.AddSubmenu("File")
	fileMenu.AddText("Open File...", keys.CmdOrCtrl("o"), func(_ *menu.CallbackData) {
		wailsRuntime.EventsEmit(app.ctx, "menu:open_file")
	})
	fileMenu.AddText("Quick Open...", keys.CmdOrCtrl("p"), func(_ *menu.CallbackData) {
		wailsRuntime.EventsEmit(app.ctx, "menu:quick_open")
	})
	fileMenu.AddSeparator()
	fileMenu.AddText("Save", keys.CmdOrCtrl("s"), func(_ *menu.CallbackData) {
		wailsRuntime.EventsEmit(app.ctx, "menu:save")
	})
	fileMenu.AddText("Save As...", keys.Combo("s", keys.CmdOrCtrlKey, keys.ShiftKey), func(_ *menu.CallbackData) {
		wailsRuntime.EventsEmit(app.ctx, "menu:save_as")
	})
	fileMenu.AddSeparator()
	fileMenu.AddText("Open Directory / Workspace...", nil, func(_ *menu.CallbackData) {
		wailsRuntime.EventsEmit(app.ctx, "menu:open_workspace")
	})
	fileMenu.AddSeparator()
	fileMenu.AddText("Exit", nil, func(_ *menu.CallbackData) {
		wailsRuntime.Quit(app.ctx)
	})

	settingsMenu := appMenu.AddSubmenu("Settings")
	settingsMenu.AddText("Preferences...", keys.CmdOrCtrl(","), func(_ *menu.CallbackData) {
		wailsRuntime.EventsEmit(app.ctx, "menu:settings")
	})

	helpMenu := appMenu.AddSubmenu("Help")
	helpMenu.AddText("About", nil, func(_ *menu.CallbackData) {
		wailsRuntime.EventsEmit(app.ctx, "menu:about")
	})
	helpMenu.AddText("Version History", nil, func(_ *menu.CallbackData) {
		wailsRuntime.EventsEmit(app.ctx, "menu:version_history")
	})
	helpMenu.AddSeparator()
	helpMenu.AddText("GitHub Issues", nil, func(_ *menu.CallbackData) {
		wailsRuntime.BrowserOpenURL(app.ctx, "https://github.com/sasch/agy-md-editor/issues")
	})

	err := wails.Run(&options.App{
		Title:             "AGY Markdown Editor v0.2.0",
		Width:             1280,
		Height:            850,
		MinWidth:          900,
		MinHeight:         600,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		BackgroundColour: &options.RGBA{R: 24, G: 24, B: 27, A: 1}, // dark zinc theme
		OnStartup:        app.startup,
		Menu:             appMenu,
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

