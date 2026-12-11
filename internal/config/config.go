package config

import (
	"encoding/json"
	"os"
	"path/filepath"
)

type AppConfig struct {
	LastWorkspace    string   `json:"last_workspace"`
	RecentWorkspaces []string `json:"recent_workspaces"`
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

	return os.WriteFile(cfgPath, data, 0644)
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
