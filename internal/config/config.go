package config

import (
	"encoding/json"
	"os"
	"path/filepath"
)

// WindowState stores the last known desktop window size, position, and maximized state.
type WindowState struct {
	Width     int  `json:"width"`
	Height    int  `json:"height"`
	X         int  `json:"x"`
	Y         int  `json:"y"`
	HasPos    bool `json:"has_pos,omitempty"`
	Maximised bool `json:"maximised,omitempty"`
}

// CalendarSource stores a single configured iCal subscription or local .ics file.
// Stored globally in config.json (outside any workspace Git repository) so secret URLs are never committed.
type CalendarSource struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Kind     string `json:"kind"`     // "url" or "file"
	Location string `json:"location"` // remote .ics/webcal URL or local .ics path
	Color    string `json:"color"`
	Enabled  bool   `json:"enabled"`
	Email    string `json:"email,omitempty"` // optional owner email override (auto-detected from Google URLs / X-WR-CALNAME if empty)
}

type AppConfig struct {
	LastWorkspace    string           `json:"last_workspace"`
	RecentWorkspaces []string         `json:"recent_workspaces"`
	Window           *WindowState     `json:"window,omitempty"`
	Calendars        []CalendarSource `json:"calendars,omitempty"`
}

func getConfigPath() (string, error) {
	configDir, err := os.UserConfigDir()
	if err != nil {
		configDir = "."
	}
	appDir := filepath.Join(configDir, "agy-md-editor")
	if err := os.MkdirAll(appDir, 0755); err != nil {
		return "", err
	}
	return filepath.Join(appDir, "config.json"), nil
}

func LoadConfig() (*AppConfig, error) {
	cfgPath, err := getConfigPath()
	if err != nil {
		return &AppConfig{RecentWorkspaces: []string{}}, err
	}

	data, err := os.ReadFile(cfgPath)
	if err != nil {
		return &AppConfig{RecentWorkspaces: []string{}}, nil
	}

	var cfg AppConfig
	if err := json.Unmarshal(data, &cfg); err != nil {
		return &AppConfig{RecentWorkspaces: []string{}}, nil
	}
	if cfg.RecentWorkspaces == nil {
		cfg.RecentWorkspaces = []string{}
	}
	if cfg.Calendars == nil {
		cfg.Calendars = []CalendarSource{}
	}

	return &cfg, nil
}

func (c *AppConfig) Save() error {
	cfgPath, err := getConfigPath()
	if err != nil {
		return err
	}

	data, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}

	return os.WriteFile(cfgPath, data, 0600)
}

func (c *AppConfig) SetLastWorkspace(path string) error {
	abs, err := filepath.Abs(path)
	if err != nil {
		return err
	}

	c.LastWorkspace = abs

	// Add to recent without duplicates
	var updated []string
	updated = append(updated, abs)
	for _, p := range c.RecentWorkspaces {
		if p != abs {
			updated = append(updated, p)
		}
		if len(updated) >= 10 {
			break
		}
	}
	c.RecentWorkspaces = updated

	return c.Save()
}

// SetWindowState updates and persists the window geometry in config.json.
func (c *AppConfig) SetWindowState(state WindowState) error {
	copyState := state
	c.Window = &copyState
	return c.Save()
}

// SetCalendars replaces and persists the global list of iCal calendar sources.
func (c *AppConfig) SetCalendars(sources []CalendarSource) error {
	next := make([]CalendarSource, len(sources))
	copy(next, sources)
	c.Calendars = next
	return c.Save()
}
