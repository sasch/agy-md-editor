package config

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

func TestLoadConfigMissingAndCorrupt(t *testing.T) {
	cfgHome := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", cfgHome)

	cfg, err := LoadConfig()
	if err != nil {
		t.Fatalf("LoadConfig missing file: %v", err)
	}
	if cfg.RecentWorkspaces == nil || len(cfg.RecentWorkspaces) != 0 {
		t.Fatalf("expected non-nil empty RecentWorkspaces, got %#v", cfg.RecentWorkspaces)
	}

	// Write corrupt JSON and verify graceful fallback
	cfgPath := filepath.Join(cfgHome, "agy-md-editor", "config.json")
	if err := os.WriteFile(cfgPath, []byte("{not-json"), 0644); err != nil {
		t.Fatal(err)
	}
	cfg, err = LoadConfig()
	if err != nil {
		t.Fatalf("LoadConfig corrupt file: %v", err)
	}
	if cfg.RecentWorkspaces == nil {
		t.Fatalf("expected non-nil RecentWorkspaces on corrupt JSON")
	}
}

func TestSetLastWorkspaceDeduplicatesAndCapsAtTen(t *testing.T) {
	cfgHome := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", cfgHome)

	cfg, err := LoadConfig()
	if err != nil {
		t.Fatalf("LoadConfig: %v", err)
	}

	base := t.TempDir()
	for i := 0; i < 12; i++ {
		dir := filepath.Join(base, fmt.Sprintf("ws-%02d", i))
		if err := cfg.SetLastWorkspace(dir); err != nil {
			t.Fatalf("SetLastWorkspace %d: %v", i, err)
		}
	}

	if len(cfg.RecentWorkspaces) != 10 {
		t.Fatalf("expected cap of 10 recent workspaces, got %d", len(cfg.RecentWorkspaces))
	}

	// Re-selecting an earlier workspace bumps it to index 0 without duplicating
	target := filepath.Join(base, "ws-05")
	if err := cfg.SetLastWorkspace(target); err != nil {
		t.Fatalf("SetLastWorkspace bump: %v", err)
	}
	if cfg.LastWorkspace != target || cfg.RecentWorkspaces[0] != target {
		t.Fatalf("expected %q at top, got Last=%q Recent[0]=%q", target, cfg.LastWorkspace, cfg.RecentWorkspaces[0])
	}
	count := 0
	for _, p := range cfg.RecentWorkspaces {
		if p == target {
			count++
		}
	}
	if count != 1 {
		t.Fatalf("expected no duplicate entries for %q, found %d", target, count)
	}

	// Reload from disk and verify persistence
	reloaded, err := LoadConfig()
	if err != nil {
		t.Fatalf("reload LoadConfig: %v", err)
	}
	if reloaded.LastWorkspace != target || len(reloaded.RecentWorkspaces) != 10 {
		t.Fatalf("unexpected reloaded config: %+v", reloaded)
	}
}

func TestSetWindowStatePersistsAndReloads(t *testing.T) {
	cfgHome := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", cfgHome)

	cfg, err := LoadConfig()
	if err != nil {
		t.Fatalf("LoadConfig: %v", err)
	}
	if cfg.Window != nil {
		t.Fatalf("expected nil Window on fresh config, got %+v", cfg.Window)
	}

	want := WindowState{
		Width:     920,
		Height:    1100,
		X:         0,
		Y:         0,
		HasPos:    true,
		Maximised: false,
	}
	if err := cfg.SetWindowState(want); err != nil {
		t.Fatalf("SetWindowState: %v", err)
	}

	reloaded, err := LoadConfig()
	if err != nil {
		t.Fatalf("reload LoadConfig: %v", err)
	}
	if reloaded.Window == nil {
		t.Fatalf("expected persisted WindowState, got nil")
	}
	if *reloaded.Window != want {
		t.Fatalf("reloaded WindowState = %+v, want %+v", *reloaded.Window, want)
	}
}

func TestSetCalendarsPersistsAndReloads(t *testing.T) {
	cfgHome := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", cfgHome)

	cfg, err := LoadConfig()
	if err != nil {
		t.Fatalf("LoadConfig: %v", err)
	}
	want := []CalendarSource{
		{
			ID:       "work-1",
			Name:     "Work",
			Kind:     "url",
			Location: "https://example.com/secret.ics",
			Color:    "#3b82f6",
			Enabled:  true,
		},
		{
			ID:       "local-1",
			Name:     "Local",
			Kind:     "file",
			Location: "/tmp/events.ics",
			Color:    "#10b981",
			Enabled:  false,
		},
	}
	if err := cfg.SetCalendars(want); err != nil {
		t.Fatalf("SetCalendars: %v", err)
	}

	reloaded, err := LoadConfig()
	if err != nil {
		t.Fatalf("reload LoadConfig: %v", err)
	}
	if len(reloaded.Calendars) != 2 || reloaded.Calendars[0] != want[0] || reloaded.Calendars[1] != want[1] {
		t.Fatalf("reloaded Calendars = %+v, want %+v", reloaded.Calendars, want)
	}
}
