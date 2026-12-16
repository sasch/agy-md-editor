package main

import (
	"github.com/sasch/agy-md-editor/internal/config"
	"github.com/wailsapp/wails/v2/pkg/options"
	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

const (
	DefaultWindowWidth  = 950
	DefaultWindowHeight = 1280
	MinWindowWidth      = 600
	MinWindowHeight     = 600

	screenMarginX = 40
	screenMarginY = 80
)

// ScreenBounds describes logical monitor dimensions in Wails pixel coordinates.
type ScreenBounds struct {
	Width     int
	Height    int
	IsCurrent bool
	IsPrimary bool
}

// StartupWindowAction describes runtime adjustments to apply once the window is ready.
type StartupWindowAction struct {
	Width          int
	Height         int
	X              int
	Y              int
	ApplySize      bool
	ApplyPos       bool
	Center         bool
	ShouldMaximise bool
}

// initialWindowOptions returns the initial options.App dimensions and start state
// before creating the native window so saved dimensions apply immediately without flicker.
func initialWindowOptions(cfg *config.AppConfig) (width, height int, startState options.WindowStartState) {
	width = DefaultWindowWidth
	height = DefaultWindowHeight
	startState = options.Normal

	if cfg == nil || cfg.Window == nil {
		return width, height, startState
	}

	ws := cfg.Window
	if ws.Width >= MinWindowWidth {
		width = ws.Width
	}
	if ws.Height >= MinWindowHeight {
		height = ws.Height
	}
	// If a saved position exists alongside Maximised, keep startState Normal so domReady
	// can move the window to the saved monitor first, then maximize on that monitor.
	if ws.Maximised && !ws.HasPos {
		startState = options.Maximised
	}
	return width, height, startState
}

func screensFromWails(screens []wailsRuntime.Screen) []ScreenBounds {
	out := make([]ScreenBounds, 0, len(screens))
	for _, s := range screens {
		w := s.Size.Width
		h := s.Size.Height
		if w <= 0 {
			w = s.Width
		}
		if h <= 0 {
			h = s.Height
		}
		if w > 0 && h > 0 {
			out = append(out, ScreenBounds{
				Width:     w,
				Height:    h,
				IsCurrent: s.IsCurrent,
				IsPrimary: s.IsPrimary,
			})
		}
	}
	return out
}

func pickActiveScreen(screens []ScreenBounds) (ScreenBounds, bool) {
	for _, s := range screens {
		if s.IsCurrent {
			return s, true
		}
	}
	for _, s := range screens {
		if s.IsPrimary {
			return s, true
		}
	}
	if len(screens) > 0 {
		return screens[0], true
	}
	return ScreenBounds{}, false
}

// resolveStartupGeometry computes safe window size/position adjustments for domReady.
// When no prior WindowState exists, it clamps 950x1280 to the active screen if needed.
// When a prior WindowState exists, it restores size, position, and maximized state while
// guarding against off-screen positions after display layout changes.
func resolveStartupGeometry(saved *config.WindowState, screens []ScreenBounds) StartupWindowAction {
	active, hasActive := pickActiveScreen(screens)

	if saved == nil {
		w := DefaultWindowWidth
		h := DefaultWindowHeight
		if hasActive {
			maxW := max(MinWindowWidth, active.Width-screenMarginX)
			maxH := max(MinWindowHeight, active.Height-screenMarginY)
			if w > maxW {
				w = maxW
			}
			if h > maxH {
				h = maxH
			}
		}
		if w != DefaultWindowWidth || h != DefaultWindowHeight {
			return StartupWindowAction{
				Width:     w,
				Height:    h,
				ApplySize: true,
				Center:    true,
			}
		}
		return StartupWindowAction{}
	}

	w := saved.Width
	if w < MinWindowWidth {
		w = DefaultWindowWidth
	}
	h := saved.Height
	if h < MinWindowHeight {
		h = DefaultWindowHeight
	}

	maxScreenW := 0
	maxScreenH := 0
	totalW := 0
	totalH := 0
	for _, s := range screens {
		if s.Width > maxScreenW {
			maxScreenW = s.Width
		}
		if s.Height > maxScreenH {
			maxScreenH = s.Height
		}
		totalW += s.Width
		totalH += s.Height
	}

	action := StartupWindowAction{
		Width:          w,
		Height:         h,
		ShouldMaximise: saved.Maximised,
	}

	if maxScreenW > 0 && w > maxScreenW {
		w = max(MinWindowWidth, maxScreenW-screenMarginX)
		action.Width = w
		action.ApplySize = true
	}
	if maxScreenH > 0 && h > maxScreenH {
		h = max(MinWindowHeight, maxScreenH-screenMarginY)
		action.Height = h
		action.ApplySize = true
	}

	if saved.HasPos {
		switch {
		case len(screens) == 1 && hasActive:
			minVisibleX := min(w, 200)
			maxX := max(0, active.Width-minVisibleX)
			maxY := max(0, active.Height-80)
			clampedX := clampInt(saved.X, 0, maxX)
			clampedY := clampInt(saved.Y, 0, maxY)
			action.X = clampedX
			action.Y = clampedY
			action.ApplyPos = true
		case len(screens) > 1:
			// Multi-monitor coordinates can be negative (monitor left/above primary)
			// or exceed the primary screen dimensions. Reject only clearly invalid values.
			if saved.X > -totalW && saved.X < totalW && saved.Y > -totalH && saved.Y < totalH {
				action.X = saved.X
				action.Y = saved.Y
				action.ApplyPos = true
			} else {
				action.Center = true
			}
		default:
			if saved.X > -10000 && saved.X < 10000 && saved.Y > -10000 && saved.Y < 10000 {
				action.X = saved.X
				action.Y = saved.Y
				action.ApplyPos = true
			} else {
				action.Center = true
			}
		}
	}

	return action
}

// captureWindowState builds the WindowState to persist when closing the app.
// Returns ok=false if the window is minimized or has invalid dimensions so previous
// valid geometry is preserved instead of overwritten.
func captureWindowState(
	prev *config.WindowState,
	w, h, x, y int,
	isMaximised, isMinimised, isFullscreen bool,
) (config.WindowState, bool) {
	if isMinimised {
		return config.WindowState{}, false
	}

	if isMaximised || isFullscreen {
		next := config.WindowState{
			Width:     DefaultWindowWidth,
			Height:    DefaultWindowHeight,
			Maximised: true,
		}
		if prev != nil && prev.Width >= MinWindowWidth && prev.Height >= MinWindowHeight {
			next.Width = prev.Width
			next.Height = prev.Height
			next.X = prev.X
			next.Y = prev.Y
			next.HasPos = prev.HasPos
		} else if w >= MinWindowWidth && h >= MinWindowHeight {
			next.Width = w
			next.Height = h
			next.X = x
			next.Y = y
			next.HasPos = true
		}
		return next, true
	}

	if w < MinWindowWidth || h < MinWindowHeight {
		return config.WindowState{}, false
	}
	// Guard against off-screen sentinel coordinates reported on Windows during minimize/close
	if x <= -16000 || y <= -16000 {
		return config.WindowState{}, false
	}

	return config.WindowState{
		Width:     w,
		Height:    h,
		X:         x,
		Y:         y,
		HasPos:    true,
		Maximised: false,
	}, true
}

func clampInt(v, lo, hi int) int {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}
