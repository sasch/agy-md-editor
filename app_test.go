package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync"
	"testing"

	"github.com/sasch/agy-md-editor/internal/config"
	"github.com/sasch/agy-md-editor/internal/workspace"
)

func TestAssetHandlerServesWorkspaceFilesAndBlocksTraversal(t *testing.T) {
	base := t.TempDir()
	wsDir := filepath.Join(base, "vault")
	secretDir := filepath.Join(base, "vault-secret")
	if err := os.MkdirAll(filepath.Join(wsDir, "assets"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(secretDir, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(wsDir, "assets", "pic.txt"), []byte("ok-asset"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(secretDir, "secret.txt"), []byte("top-secret"), 0644); err != nil {
		t.Fatal(err)
	}

	ws, err := workspace.New(wsDir)
	if err != nil {
		t.Fatal(err)
	}
	app := &App{ws: ws}
	handler := app.AssetHandler()

	// Valid asset request
	req := httptest.NewRequest(http.MethodGet, "/assets/pic.txt", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || rec.Body.String() != "ok-asset" {
		t.Fatalf("expected 200 ok-asset, got %d %q", rec.Code, rec.Body.String())
	}

	// Path traversal into sibling-prefix directory must be rejected
	reqBad := httptest.NewRequest(http.MethodGet, "/../vault-secret/secret.txt", nil)
	recBad := httptest.NewRecorder()
	handler.ServeHTTP(recBad, reqBad)
	if recBad.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden for traversal, got %d", recBad.Code)
	}
}

func TestAppConcurrentSwitchWorkspaceAndReads(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())

	dir1 := t.TempDir()
	dir2 := t.TempDir()
	ws, err := workspace.New(dir1)
	if err != nil {
		t.Fatal(err)
	}
	cfg, err := config.LoadConfig()
	if err != nil {
		t.Fatal(err)
	}
	app := &App{
		ws:        ws,
		appConfig: cfg,
	}
	defer app.shutdown(nil)

	var wg sync.WaitGroup
	for i := 0; i < 6; i++ {
		wg.Add(2)
		go func(idx int) {
			defer wg.Done()
			target := dir1
			if idx%2 == 1 {
				target = dir2
			}
			if _, err := app.SwitchWorkspace(target); err != nil {
				t.Errorf("SwitchWorkspace(%s): %v", target, err)
			}
		}(i)
		go func() {
			defer wg.Done()
			_ = app.GetWorkspaceInfo()
			recent := app.GetRecentWorkspaces()
			if len(recent) > 0 {
				recent[0] = "mutated-by-caller"
			}
		}()
	}
	wg.Wait()

	// Verify caller mutation did not corrupt internal AppConfig slice
	for _, p := range app.GetRecentWorkspaces() {
		if p == "mutated-by-caller" {
			t.Fatalf("GetRecentWorkspaces returned aliased internal slice")
		}
	}
}
