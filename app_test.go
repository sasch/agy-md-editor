package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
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

func TestStartupWithoutConfigLeavesWorkspaceUnset(t *testing.T) {
	cfgHome := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", cfgHome)

	origArgs := os.Args
	os.Args = []string{"agy-md-editor"}
	t.Cleanup(func() { os.Args = origArgs })

	app := NewApp()
	app.startup(nil)
	defer app.shutdown(nil)

	state := app.GetStartupState()
	if state.HasWorkspace || !state.NeedsSetup {
		t.Fatalf("expected HasWorkspace=false, NeedsSetup=true; got %+v", state)
	}
	if state.MissingLastWorkspace != "" {
		t.Fatalf("expected empty MissingLastWorkspace on fresh install, got %q", state.MissingLastWorkspace)
	}

	info := app.GetWorkspaceInfo()
	if info["root"] != "" {
		t.Fatalf("expected empty workspace root on first launch, got %q", info["root"])
	}
	tree, err := app.GetTree()
	if err != nil || tree != nil {
		t.Fatalf("expected (nil, nil) from GetTree with no workspace, got (%v, %v)", tree, err)
	}
	results, err := app.Search("hello")
	if err != nil || len(results) != 0 {
		t.Fatalf("expected empty Search results with no workspace, got (%v, %v)", results, err)
	}
	if err := app.CreateItem("note.md", false); err == nil {
		t.Fatalf("expected error from CreateItem with no workspace")
	}

	// Ensure config.json was not written with the current working directory
	cfg, err := config.LoadConfig()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.LastWorkspace != "" {
		t.Fatalf("expected LastWorkspace to remain empty, got %q", cfg.LastWorkspace)
	}
}

func TestStartupWithMissingLastWorkspaceReportsMissingAndFiltersRecent(t *testing.T) {
	cfgHome := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", cfgHome)

	origArgs := os.Args
	os.Args = []string{"agy-md-editor"}
	t.Cleanup(func() { os.Args = origArgs })

	existingDir := t.TempDir()
	missingDir := filepath.Join(t.TempDir(), "deleted-vault")

	cfg, err := config.LoadConfig()
	if err != nil {
		t.Fatal(err)
	}
	if err := cfg.SetLastWorkspace(existingDir); err != nil {
		t.Fatal(err)
	}
	if err := cfg.SetLastWorkspace(missingDir); err != nil {
		t.Fatal(err)
	}

	app := NewApp()
	app.startup(nil)
	defer app.shutdown(nil)

	state := app.GetStartupState()
	if state.HasWorkspace || !state.NeedsSetup {
		t.Fatalf("expected NeedsSetup=true when LastWorkspace is missing, got %+v", state)
	}
	if state.MissingLastWorkspace != missingDir {
		t.Fatalf("MissingLastWorkspace = %q, want %q", state.MissingLastWorkspace, missingDir)
	}
	if len(state.ValidRecent) != 1 || state.ValidRecent[0] != existingDir {
		t.Fatalf("ValidRecent = %#v, want [%q]", state.ValidRecent, existingDir)
	}
}

func TestCreateWorkspaceFolder(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())

	cfg, err := config.LoadConfig()
	if err != nil {
		t.Fatal(err)
	}
	app := NewAppWithConfig(cfg)
	defer app.shutdown(nil)

	parent := t.TempDir()

	// Reject path traversal in folder name
	if _, err := app.CreateWorkspaceFolder(parent, "../escape", true); err == nil {
		t.Fatalf("expected error for traversal folder name")
	}

	created, err := app.CreateWorkspaceFolder(parent, "My Notes", true)
	if err != nil {
		t.Fatalf("CreateWorkspaceFolder: %v", err)
	}
	wantDir := filepath.Join(parent, "My Notes")
	if created != wantDir {
		t.Fatalf("created = %q, want %q", created, wantDir)
	}

	welcomeData, err := os.ReadFile(filepath.Join(created, "Welcome.md"))
	if err != nil {
		t.Fatalf("expected Welcome.md to exist: %v", err)
	}
	if !strings.Contains(string(welcomeData), "Welcome to AGY Markdown Editor") {
		t.Fatalf("unexpected Welcome.md content: %q", string(welcomeData))
	}

	if gotRoot := app.GetWorkspaceInfo()["root"]; gotRoot != wantDir {
		t.Fatalf("active workspace root = %q, want %q", gotRoot, wantDir)
	}

	// Creating the same folder again must fail rather than clobbering
	if _, err := app.CreateWorkspaceFolder(parent, "My Notes", false); err == nil {
		t.Fatalf("expected error when folder already exists")
	}
}

func TestCloneWorkspaceRepo(t *testing.T) {
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git CLI not installed")
	}

	t.Setenv("XDG_CONFIG_HOME", t.TempDir())

	// Create a local source git repository to clone
	srcRepo := t.TempDir()
	runGit := func(args ...string) {
		t.Helper()
		cmd := exec.Command("git", args...)
		cmd.Dir = srcRepo
		cmd.Env = append(os.Environ(),
			"GIT_AUTHOR_NAME=Tester",
			"GIT_AUTHOR_EMAIL=tester@example.com",
			"GIT_COMMITTER_NAME=Tester",
			"GIT_COMMITTER_EMAIL=tester@example.com",
		)
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("git %v failed: %v\n%s", args, err, string(out))
		}
	}
	runGit("init")
	if err := os.WriteFile(filepath.Join(srcRepo, "README.md"), []byte("# Notes\n"), 0644); err != nil {
		t.Fatal(err)
	}
	runGit("add", "README.md")
	runGit("commit", "-m", "init")

	cfg, err := config.LoadConfig()
	if err != nil {
		t.Fatal(err)
	}
	app := NewAppWithConfig(cfg)
	defer app.shutdown(nil)

	destParent := t.TempDir()
	clonedDir, err := app.CloneWorkspaceRepo(srcRepo, destParent, "cloned-notes")
	if err != nil {
		t.Fatalf("CloneWorkspaceRepo: %v", err)
	}
	wantDir := filepath.Join(destParent, "cloned-notes")
	if clonedDir != wantDir {
		t.Fatalf("clonedDir = %q, want %q", clonedDir, wantDir)
	}
	if _, err := os.Stat(filepath.Join(clonedDir, "README.md")); err != nil {
		t.Fatalf("expected cloned README.md: %v", err)
	}
	if gotRoot := app.GetWorkspaceInfo()["root"]; gotRoot != wantDir {
		t.Fatalf("active workspace root = %q, want %q", gotRoot, wantDir)
	}
}

func TestEnsureCalendarNoteCreatesAndNeverOverwrites(t *testing.T) {
	wsDir := t.TempDir()
	ws, err := workspace.New(wsDir)
	if err != nil {
		t.Fatal(err)
	}
	app := &App{ws: ws}

	res, err := app.EnsureCalendarNote("Meetings/2026-12-16 - Sync.md", "# Sync\n")
	if err != nil {
		t.Fatalf("EnsureCalendarNote create: %v", err)
	}
	if !res.Created || res.Path != "Meetings/2026-12-16 - Sync.md" {
		t.Fatalf("unexpected create result: %+v", res)
	}

	// Second call must NOT overwrite existing user edits
	absFile := filepath.Join(wsDir, "Meetings", "2026-12-16 - Sync.md")
	if err := os.WriteFile(absFile, []byte("# Sync\nUser notes here.\n"), 0644); err != nil {
		t.Fatal(err)
	}
	res2, err := app.EnsureCalendarNote("Meetings/2026-12-16 - Sync.md", "# Overwritten\n")
	if err != nil {
		t.Fatalf("EnsureCalendarNote existing: %v", err)
	}
	if res2.Created {
		t.Fatalf("expected Created=false for existing file")
	}
	data, _ := os.ReadFile(absFile)
	if !strings.Contains(string(data), "User notes here.") {
		t.Fatalf("existing note content was overwritten: %q", string(data))
	}

	// Path traversal must be rejected
	if _, err := app.EnsureCalendarNote("../escape.md", "bad"); err == nil {
		t.Fatalf("expected error for path traversal outside workspace")
	}
}

func TestCalendarSourcesRoundTrip(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	cfg, err := config.LoadConfig()
	if err != nil {
		t.Fatal(err)
	}
	app := NewAppWithConfig(cfg)

	sources := []config.CalendarSource{
		{ID: "cal-1", Name: "Work", Kind: "url", Location: "https://example.com/cal.ics", Color: "#3b82f6", Enabled: true},
	}
	if err := app.SaveCalendarSources(sources); err != nil {
		t.Fatalf("SaveCalendarSources: %v", err)
	}
	got := app.GetCalendarSources()
	if len(got) != 1 || got[0].Name != "Work" || got[0].Location != "https://example.com/cal.ics" {
		t.Fatalf("unexpected GetCalendarSources: %+v", got)
	}
}

func TestResolveLocalTargetPath(t *testing.T) {
	wsDir := t.TempDir()
	ws, err := workspace.New(wsDir)
	if err != nil {
		t.Fatal(err)
	}

	// Windows file:/// drive URI
	got, err := resolveLocalTargetPath(
		"file:///G:/Shared%20drives/1%20SL%20intern/Zettelkasten_Roche/30_Resources/Knowledge/Workday_Ziele_Vergleich_2026_2027.html",
		ws,
		"windows",
	)
	want := `G:\Shared drives\1 SL intern\Zettelkasten_Roche\30_Resources\Knowledge\Workday_Ziele_Vergleich_2026_2027.html`
	if err != nil || got != want {
		t.Fatalf("windows file:/// URI: got (%q, %v), want (%q, nil)", got, err, want)
	}

	// Windows UNC file:// URI
	got, err = resolveLocalTargetPath("file://fileserver/Shared/doc%201.pdf", ws, "windows")
	want = `\\fileserver\Shared\doc 1.pdf`
	if err != nil || got != want {
		t.Fatalf("windows UNC URI: got (%q, %v), want (%q, nil)", got, err, want)
	}

	// Quoted raw Windows path
	got, err = resolveLocalTargetPath(`"G:\Shared drives\1 SL intern\Workday.html"`, ws, "windows")
	want = `G:\Shared drives\1 SL intern\Workday.html`
	if err != nil || got != want {
		t.Fatalf("quoted windows path: got (%q, %v), want (%q, nil)", got, err, want)
	}

	// Linux file:/// URI with percent-encoding and fragment
	got, err = resolveLocalTargetPath("file:///home/sasch/my%20docs/file%231.html#top", ws, "linux")
	want = "/home/sasch/my docs/file#1.html"
	if err != nil || got != want {
		t.Fatalf("linux file:/// URI: got (%q, %v), want (%q, nil)", got, err, want)
	}

	// Workspace-relative path
	got, err = resolveLocalTargetPath("30_Resources/Knowledge/Workday.html", ws, "linux")
	want = filepath.Join(wsDir, "30_Resources", "Knowledge", "Workday.html")
	if err != nil || got != want {
		t.Fatalf("workspace-relative path: got (%q, %v), want (%q, nil)", got, err, want)
	}

	// Reject traversal outside workspace
	if _, err := resolveLocalTargetPath("../../etc/passwd", ws, "linux"); err == nil {
		t.Fatalf("expected error for relative path traversal")
	}

	// Reject NUL/newline injection and empty values
	for _, bad := range []string{"", "   ", "foo\x00bar", "foo\nbar", "foo\rbar"} {
		if _, err := resolveLocalTargetPath(bad, ws, "linux"); err == nil {
			t.Fatalf("expected error for invalid target %q", bad)
		}
	}
}

func TestRevealInFileManagerValidation(t *testing.T) {
	wsDir := t.TempDir()
	ws, err := workspace.New(wsDir)
	if err != nil {
		t.Fatal(err)
	}
	app := &App{ws: ws}

	if err := app.RevealInFileManager(""); err == nil {
		t.Fatalf("expected error for empty path")
	}
	if err := app.RevealInFileManager("../../etc/passwd"); err == nil {
		t.Fatalf("expected error for traversal path")
	}
	if err := app.RevealInFileManager("missing-note.md"); err == nil {
		t.Fatalf("expected error for missing file")
	}
}

func TestAppBookmarksRoundTrip(t *testing.T) {
	emptyApp := &App{}
	emptyData, err := emptyApp.GetBookmarks()
	if err != nil || emptyData == nil || len(emptyData.Pinned) != 0 || len(emptyData.Groups) != 0 {
		t.Fatalf("nil workspace GetBookmarks: got (%+v, %v)", emptyData, err)
	}
	if err := emptyApp.SaveBookmarks(workspace.BookmarksData{}); err == nil {
		t.Fatalf("expected error from SaveBookmarks with no workspace")
	}

	wsDir := t.TempDir()
	ws, err := workspace.New(wsDir)
	if err != nil {
		t.Fatal(err)
	}
	app := &App{ws: ws}

	input := workspace.BookmarksData{
		Pinned: []workspace.PinnedNote{{Path: "home.md", Label: "Home"}},
		Groups: []workspace.BookmarkGroup{
			{
				ID:    "grp-1",
				Name:  "Projects",
				Color: "#3b82f6",
				Items: []workspace.BookmarkItem{{Path: "projects", IsDir: true}},
			},
		},
	}
	if err := app.SaveBookmarks(input); err != nil {
		t.Fatalf("SaveBookmarks: %v", err)
	}
	got, err := app.GetBookmarks()
	if err != nil {
		t.Fatalf("GetBookmarks: %v", err)
	}
	if len(got.Pinned) != 1 || got.Pinned[0].Path != "home.md" || len(got.Groups) != 1 || got.Groups[0].Name != "Projects" {
		t.Fatalf("unexpected round-trip bookmarks: %+v", got)
	}
}
