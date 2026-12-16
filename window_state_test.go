package main

import (
	"testing"

	"github.com/sasch/agy-md-editor/internal/config"
	"github.com/wailsapp/wails/v2/pkg/options"
)

func TestInitialWindowOptions(t *testing.T) {
	w, h, state := initialWindowOptions(nil)
	if w != 950 || h != 1280 || state != options.Normal {
		t.Fatalf("default options = (%d, %d, %v), want (950, 1280, Normal)", w, h, state)
	}

	cfgSaved := &config.AppConfig{
		Window: &config.WindowState{
			Width:  1040,
			Height: 920,
			X:      120,
			Y:      80,
			HasPos: true,
		},
	}
	w, h, state = initialWindowOptions(cfgSaved)
	if w != 1040 || h != 920 || state != options.Normal {
		t.Fatalf("saved normal options = (%d, %d, %v), want (1040, 920, Normal)", w, h, state)
	}

	// Maximised without saved position uses options.Maximised directly
	cfgMaxNoPos := &config.AppConfig{
		Window: &config.WindowState{
			Width:     900,
			Height:    1000,
			Maximised: true,
		},
	}
	w, h, state = initialWindowOptions(cfgMaxNoPos)
	if w != 900 || h != 1000 || state != options.Maximised {
		t.Fatalf("saved maximised (no pos) = (%d, %d, %v), want (900, 1000, Maximised)", w, h, state)
	}

	// Maximised WITH saved position defers maximise to domReady so position applies first
	cfgMaxWithPos := &config.AppConfig{
		Window: &config.WindowState{
			Width:     900,
			Height:    1000,
			X:         2000,
			Y:         50,
			HasPos:    true,
			Maximised: true,
		},
	}
	w, h, state = initialWindowOptions(cfgMaxWithPos)
	if w != 900 || h != 1000 || state != options.Normal {
		t.Fatalf("saved maximised (with pos) = (%d, %d, %v), want (900, 1000, Normal)", w, h, state)
	}
}

func TestResolveStartupGeometryFirstLaunchClamping(t *testing.T) {
	// Tall monitor fits 950x1280 with margin -> no adjustment
	tall := []ScreenBounds{{Width: 2560, Height: 1440, IsCurrent: true, IsPrimary: true}}
	act := resolveStartupGeometry(nil, tall)
	if act.ApplySize || act.ApplyPos || act.Center {
		t.Fatalf("expected no adjustment on 1440p monitor, got %+v", act)
	}

	// 1080p laptop monitor -> height clamped to 1080-80 = 1000 and centered
	laptop := []ScreenBounds{{Width: 1920, Height: 1080, IsCurrent: true, IsPrimary: true}}
	act = resolveStartupGeometry(nil, laptop)
	if !act.ApplySize || !act.Center {
		t.Fatalf("expected clamping and centering on 1080p monitor, got %+v", act)
	}
	if act.Width != 950 || act.Height != 1000 {
		t.Fatalf("clamped size = (%d, %d), want (950, 1000)", act.Width, act.Height)
	}
}

func TestResolveStartupGeometryRestoresAndGuardsPosition(t *testing.T) {
	// Single monitor: offscreen position from unplugged secondary monitor is clamped back in bounds
	single := []ScreenBounds{{Width: 1920, Height: 1080, IsCurrent: true, IsPrimary: true}}
	savedOffscreen := &config.WindowState{
		Width:  900,
		Height: 800,
		X:      2400,
		Y:      1500,
		HasPos: true,
	}
	act := resolveStartupGeometry(savedOffscreen, single)
	if !act.ApplyPos {
		t.Fatalf("expected ApplyPos=true")
	}
	if act.X < 0 || act.X > 1920-200 {
		t.Fatalf("expected clamped X within [0, 1720], got %d", act.X)
	}
	if act.Y < 0 || act.Y > 1080-80 {
		t.Fatalf("expected clamped Y within [0, 1000], got %d", act.Y)
	}

	// Multi-monitor: negative X on left monitor is preserved
	multi := []ScreenBounds{
		{Width: 1920, Height: 1080, IsPrimary: true},
		{Width: 1920, Height: 1080, IsCurrent: true},
	}
	savedLeftMonitor := &config.WindowState{
		Width:     850,
		Height:    950,
		X:         -1100,
		Y:         60,
		HasPos:    true,
		Maximised: true,
	}
	act = resolveStartupGeometry(savedLeftMonitor, multi)
	if !act.ApplyPos || act.X != -1100 || act.Y != 60 || !act.ShouldMaximise {
		t.Fatalf("multi-monitor restore = %+v, want X=-1100 Y=60 ShouldMaximise=true", act)
	}
}

func TestCaptureWindowState(t *testing.T) {
	prev := &config.WindowState{
		Width:  900,
		Height: 1020,
		X:      150,
		Y:      40,
		HasPos: true,
	}

	// Minimized windows must not overwrite saved state
	if _, ok := captureWindowState(prev, 160, 28, -32000, -32000, false, true, false); ok {
		t.Fatalf("expected captureWindowState to reject minimized window")
	}

	// Maximized window preserves prior normal geometry and marks Maximised=true
	got, ok := captureWindowState(prev, 1920, 1080, 0, 0, true, false, false)
	if !ok {
		t.Fatalf("expected ok=true for maximized window")
	}
	if !got.Maximised || got.Width != 900 || got.Height != 1020 || got.X != 150 || got.Y != 40 || !got.HasPos {
		t.Fatalf("maximized capture = %+v, expected preserved normal bounds + Maximised=true", got)
	}

	// Normal window persists exact size and position
	got, ok = captureWindowState(prev, 1100, 960, 220, 90, false, false, false)
	if !ok {
		t.Fatalf("expected ok=true for normal window")
	}
	if got.Maximised || got.Width != 1100 || got.Height != 960 || got.X != 220 || got.Y != 90 || !got.HasPos {
		t.Fatalf("normal capture = %+v", got)
	}
}
