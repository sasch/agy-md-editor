package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/pkg/browser"
	"github.com/sasch/agy-md-editor/internal/calendar"
	"github.com/sasch/agy-md-editor/internal/clipboard"
	"github.com/sasch/agy-md-editor/internal/config"
	"github.com/sasch/agy-md-editor/internal/git"
	"github.com/sasch/agy-md-editor/internal/people"
	"github.com/sasch/agy-md-editor/internal/search"
	"github.com/sasch/agy-md-editor/internal/tasks"
	"github.com/sasch/agy-md-editor/internal/updater"
	"github.com/sasch/agy-md-editor/internal/watcher"
	"github.com/sasch/agy-md-editor/internal/workspace"
	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// StartupState reports workspace availability and onboarding context to the frontend.
type StartupState struct {
	HasWorkspace         bool     `json:"hasWorkspace"`
	NeedsSetup           bool     `json:"needsSetup"`
	MissingLastWorkspace string   `json:"missingLastWorkspace"`
	DefaultBrowseDir     string   `json:"defaultBrowseDir"`
	ValidRecent          []string `json:"validRecent"`
}

// CalendarNoteResult describes the result of creating or opening a note from a calendar event.
type CalendarNoteResult struct {
	Path    string `json:"path"`
	Created bool   `json:"created"`
}

// App struct manages the core desktop application lifecycle and backend API
type App struct {
	ctx                  context.Context
	mu                   sync.RWMutex
	ws                   *workspace.Workspace
	wt                   *watcher.Watcher
	gm                   *git.Manager
	cal                  *calendar.Manager
	appConfig            *config.AppConfig
	missingLastWorkspace string
}

// NewApp creates a new App application struct
func NewApp() *App {
	return &App{}
}

// NewAppWithConfig creates a new App initialized with a pre-loaded AppConfig.
func NewAppWithConfig(cfg *config.AppConfig) *App {
	return &App{appConfig: cfg}
}

func expandHomePath(raw string) string {
	cleanPath := strings.TrimSpace(raw)
	if cleanPath == "~" || strings.HasPrefix(cleanPath, "~/") || strings.HasPrefix(cleanPath, `~\`) {
		if home, err := os.UserHomeDir(); err == nil {
			if cleanPath == "~" {
				return home
			}
			return filepath.Join(home, cleanPath[2:])
		}
	}
	return cleanPath
}

func defaultBrowseDirectory() string {
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		return ""
	}
	docs := filepath.Join(home, "Documents")
	if fi, err := os.Stat(docs); err == nil && fi.IsDir() {
		return docs
	}
	return home
}

// startup is called when the app starts. The context is saved
// so we can call the runtime methods.
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx

	// Clean up leftover .old binary from a previous Windows self-update
	updater.CleanupOldBinary()

	a.mu.Lock()
	cfg := a.appConfig
	if cfg == nil {
		cfg, _ = config.LoadConfig()
		a.appConfig = cfg
	}
	a.mu.Unlock()

	// Initial workspace: CLI arg > LastWorkspace (if still present on disk).
	// Never fall back to the executable/working directory — leave ws nil so the
	// frontend launches the guided workspace setup modal instead.
	workspacePath := ""
	missingLast := ""
	for _, arg := range os.Args[1:] {
		if strings.HasPrefix(arg, "-") {
			continue
		}
		if fi, err := os.Stat(arg); err == nil {
			if fi.IsDir() {
				workspacePath = arg
				break
			} else {
				workspacePath = filepath.Dir(arg)
				break
			}
		}
	}

	if workspacePath == "" && cfg != nil && cfg.LastWorkspace != "" {
		if fi, err := os.Stat(cfg.LastWorkspace); err == nil && fi.IsDir() {
			workspacePath = cfg.LastWorkspace
		} else {
			missingLast = cfg.LastWorkspace
		}
	}

	if workspacePath == "" {
		a.mu.Lock()
		a.missingLastWorkspace = missingLast
		a.mu.Unlock()
		return
	}

	ws, err := workspace.New(workspacePath)
	if err != nil {
		log.Printf("Error initializing workspace at %s: %v", workspacePath, err)
		a.mu.Lock()
		a.missingLastWorkspace = workspacePath
		a.mu.Unlock()
		return
	}

	a.mu.Lock()
	a.ws = ws
	a.gm = git.New(ws)
	a.missingLastWorkspace = ""
	if a.appConfig != nil {
		_ = a.appConfig.SetLastWorkspace(ws.Root)
	}
	a.mu.Unlock()

	// Start filesystem watcher
	wt, err := watcher.New(ws)
	if err != nil {
		log.Printf("Warning: failed to start filesystem watcher: %v", err)
	} else {
		a.mu.Lock()
		a.wt = wt
		a.mu.Unlock()
		go a.watchEvents(wt)
	}
}

// domReady runs once the native window and WebView DOM are ready.
// It applies saved window geometry (or clamps the default 950x1280 portrait size to
// the active screen on smaller displays).
func (a *App) domReady(ctx context.Context) {
	if ctx == nil {
		return
	}
	a.mu.RLock()
	var saved *config.WindowState
	if a.appConfig != nil && a.appConfig.Window != nil {
		copyState := *a.appConfig.Window
		saved = &copyState
	}
	a.mu.RUnlock()

	wailsScreens, err := wailsRuntime.ScreenGetAll(ctx)
	var screens []ScreenBounds
	if err == nil {
		screens = screensFromWails(wailsScreens)
	}

	action := resolveStartupGeometry(saved, screens)
	if action.ApplySize {
		wailsRuntime.WindowSetSize(ctx, action.Width, action.Height)
	}
	if action.ApplyPos {
		wailsRuntime.WindowSetPosition(ctx, action.X, action.Y)
	}
	if action.Center {
		wailsRuntime.WindowCenter(ctx)
	}
	if action.ShouldMaximise && !wailsRuntime.WindowIsMaximised(ctx) {
		wailsRuntime.WindowMaximise(ctx)
	}
}

// saveWindowState captures the current native window size/position and writes it to config.json.
func (a *App) saveWindowState(ctx context.Context) {
	if ctx == nil {
		return
	}
	isMin := wailsRuntime.WindowIsMinimised(ctx)
	isMax := wailsRuntime.WindowIsMaximised(ctx)
	isFull := wailsRuntime.WindowIsFullscreen(ctx)
	w, h := wailsRuntime.WindowGetSize(ctx)
	x, y := wailsRuntime.WindowGetPosition(ctx)

	a.mu.Lock()
	defer a.mu.Unlock()
	if a.appConfig == nil {
		cfg, _ := config.LoadConfig()
		a.appConfig = cfg
	}
	if a.appConfig == nil {
		return
	}
	next, ok := captureWindowState(a.appConfig.Window, w, h, x, y, isMax, isMin, isFull)
	if !ok {
		return
	}
	if err := a.appConfig.SetWindowState(next); err != nil {
		log.Printf("Warning: failed to save window state: %v", err)
	}
}

// beforeClose saves window geometry while the native window handle is still active.
func (a *App) beforeClose(ctx context.Context) bool {
	a.saveWindowState(ctx)
	return false
}

// shutdown cleanly releases background resources when the app exits.
func (a *App) shutdown(_ context.Context) {
	a.mu.Lock()
	wt := a.wt
	a.wt = nil
	a.mu.Unlock()
	if wt != nil {
		_ = wt.Close()
	}
}

// GetStartupState returns whether a workspace is loaded and metadata for first-start setup.
func (a *App) GetStartupState() StartupState {
	a.mu.RLock()
	hasWs := a.ws != nil
	missing := a.missingLastWorkspace
	var recentCopy []string
	if a.appConfig != nil {
		recentCopy = append(recentCopy, a.appConfig.RecentWorkspaces...)
	}
	a.mu.RUnlock()

	validRecent := make([]string, 0, len(recentCopy))
	for _, p := range recentCopy {
		if fi, err := os.Stat(p); err == nil && fi.IsDir() {
			validRecent = append(validRecent, p)
		}
	}

	return StartupState{
		HasWorkspace:         hasWs,
		NeedsSetup:           !hasWs,
		MissingLastWorkspace: missing,
		DefaultBrowseDir:     defaultBrowseDirectory(),
		ValidRecent:          validRecent,
	}
}

func (a *App) watchEvents(wt *watcher.Watcher) {
	if wt == nil {
		return
	}
	for evt := range wt.Events() {
		if a.ctx == nil {
			continue
		}
		if evt.Type == watcher.FileChanged {
			wailsRuntime.EventsEmit(a.ctx, "file_changed", evt.Path)
		} else if evt.Type == watcher.TreeChanged {
			wailsRuntime.EventsEmit(a.ctx, "tree_changed")
		}
	}
}

// GetWorkspaceInfo returns metadata about the currently opened workspace
func (a *App) GetWorkspaceInfo() map[string]string {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.ws == nil {
		return map[string]string{"root": "", "name": ""}
	}
	return map[string]string{
		"root": a.ws.Root,
		"name": filepath.Base(a.ws.Root),
	}
}

// GetTree returns the recursive FileNode hierarchy (nil when no workspace is open)
func (a *App) GetTree() (*workspace.FileNode, error) {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.ws == nil {
		return nil, nil
	}
	return a.ws.BuildTree()
}

// ReadFile returns the text content of a file (supports workspace-relative and absolute paths)
func (a *App) ReadFile(path string) (string, error) {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if filepath.IsAbs(path) {
		data, err := os.ReadFile(filepath.Clean(path))
		if err != nil {
			return "", err
		}
		return string(data), nil
	}
	if a.ws == nil {
		return "", fmt.Errorf("no workspace open")
	}
	return a.ws.ReadFile(path)
}

// SaveFile writes content to a file (supports workspace-relative and absolute paths)
func (a *App) SaveFile(path string, content string) error {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if filepath.IsAbs(path) {
		clean := filepath.Clean(path)
		if err := os.MkdirAll(filepath.Dir(clean), 0755); err != nil {
			return err
		}
		return os.WriteFile(clean, []byte(content), 0644)
	}
	if a.ws == nil {
		return fmt.Errorf("no workspace open")
	}
	return a.ws.WriteFile(path, content)
}

// CreateItem creates a new file or directory inside the workspace
func (a *App) CreateItem(path string, isDir bool) error {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.ws == nil {
		return fmt.Errorf("no workspace open")
	}
	return a.ws.CreateItem(path, isDir)
}

// RenameItem moves or renames a file or directory inside the workspace and updates affected Markdown links
func (a *App) RenameItem(oldPath string, newPath string) (*workspace.MoveResult, error) {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.ws == nil {
		return nil, fmt.Errorf("no workspace open")
	}
	return a.ws.RenameItem(oldPath, newPath)
}

// DeleteItem moves a file or directory to system trash
func (a *App) DeleteItem(path string) error {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.ws == nil {
		return fmt.Errorf("no workspace open")
	}
	return a.ws.DeleteItem(path)
}

// SelectDirectoryDialog opens a native OS directory chooser with custom title and starting folder.
func (a *App) SelectDirectoryDialog(title string, defaultDir string) (string, error) {
	if a.ctx == nil {
		return "", fmt.Errorf("app context not initialized")
	}
	startDir := expandHomePath(defaultDir)
	if startDir == "" {
		a.mu.RLock()
		if a.ws != nil {
			startDir = a.ws.Root
		}
		a.mu.RUnlock()
	}
	if startDir == "" {
		startDir = defaultBrowseDirectory()
	}
	if title == "" {
		title = "Select Folder"
	}

	dir, err := wailsRuntime.OpenDirectoryDialog(a.ctx, wailsRuntime.OpenDialogOptions{
		Title:            title,
		DefaultDirectory: startDir,
	})
	if err != nil {
		return "", err
	}
	return dir, nil
}

// SelectWorkspaceDialog opens the native OS directory chooser window
func (a *App) SelectWorkspaceDialog() (string, error) {
	return a.SelectDirectoryDialog("Select Workspace Folder", "")
}

const starterWelcomeNote = `# Welcome to AGY Markdown Editor

Your new workspace is ready. Here are a few shortcuts and features to get started:

## Quick Shortcuts
- **New Note:** ` + "`Ctrl+N`" + `
- **Save:** ` + "`Ctrl+S`" + ` (Auto-Save is enabled by default)
- **Quick Open File:** ` + "`Ctrl+Shift+P`" + `
- **Search Across Workspace:** ` + "`Ctrl+Shift+F`" + `
- **Toggle Outline Sidebar:** ` + "`Ctrl+Alt+O`" + `
- **Print / Export PDF:** ` + "`Ctrl+P`" + `

## Editing & Diagrams
- Switch between **WYSIWYG** and **Raw Markdown** anytime from the editor toolbar.
- Create standalone **Mermaid** (` + "`.mmd`" + `) and **Excalidraw** (` + "`.excalidraw`" + `) diagrams from the File menu or Explorer, or embed them directly inside Markdown notes.
- Use the **Git** icon in the left bar to commit, pull, push, or inspect commit history when your workspace is a Git repository.
`

// CreateWorkspaceFolder creates a new workspace directory inside parentDir, optionally
// writes a starter Welcome.md note, and switches the active workspace to it.
func (a *App) CreateWorkspaceFolder(parentDir string, folderName string, createWelcomeNote bool) (string, error) {
	cleanParent := expandHomePath(parentDir)
	if cleanParent == "" {
		return "", fmt.Errorf("parent directory cannot be empty")
	}
	absParent, err := filepath.Abs(cleanParent)
	if err != nil {
		return "", fmt.Errorf("invalid parent directory: %w", err)
	}
	fi, err := os.Stat(absParent)
	if err != nil || !fi.IsDir() {
		return "", fmt.Errorf("parent directory does not exist: %s", absParent)
	}

	cleanName := strings.TrimSpace(folderName)
	if cleanName == "" || cleanName == "." || cleanName == ".." || strings.ContainsAny(cleanName, `/\`) {
		return "", fmt.Errorf("enter a valid folder name without path separators")
	}

	targetDir := filepath.Join(absParent, cleanName)
	if _, err := os.Stat(targetDir); err == nil {
		return "", fmt.Errorf("folder %q already exists in %s — use Open Existing Folder instead", cleanName, absParent)
	}

	if err := os.MkdirAll(targetDir, 0755); err != nil {
		return "", fmt.Errorf("failed to create workspace folder: %w", err)
	}

	if createWelcomeNote {
		welcomePath := filepath.Join(targetDir, "Welcome.md")
		if err := os.WriteFile(welcomePath, []byte(starterWelcomeNote), 0644); err != nil {
			return "", fmt.Errorf("created folder, but failed to write Welcome.md: %w", err)
		}
	}

	if _, err := a.SwitchWorkspace(targetDir); err != nil {
		return "", err
	}
	return targetDir, nil
}

// CloneWorkspaceRepo clones a Git repository into a subfolder of parentDir and switches to it.
func (a *App) CloneWorkspaceRepo(repoURL string, parentDir string, folderName string) (string, error) {
	cleanParent := expandHomePath(parentDir)
	if cleanParent == "" {
		return "", fmt.Errorf("destination parent directory cannot be empty")
	}
	clonedDir, err := git.CloneIntoParent(cleanParent, repoURL, folderName)
	if err != nil {
		return "", err
	}
	if _, err := a.SwitchWorkspace(clonedDir); err != nil {
		return clonedDir, err
	}
	return clonedDir, nil
}

// SwitchWorkspace switches the active workspace and re-initializes watcher & git
func (a *App) SwitchWorkspace(targetPath string) (*workspace.FileNode, error) {
	cleanPath := expandHomePath(targetPath)

	absPath, err := filepath.Abs(cleanPath)
	if err != nil {
		return nil, fmt.Errorf("invalid path: %w", err)
	}

	fi, err := os.Stat(absPath)
	if err != nil || !fi.IsDir() {
		return nil, fmt.Errorf("directory does not exist: %s", absPath)
	}

	newWs, err := workspace.New(absPath)
	if err != nil {
		return nil, err
	}

	newWatcher, err := watcher.New(newWs)
	if err != nil {
		log.Printf("Warning: failed to start watcher on %s: %v", absPath, err)
	}

	newGit := git.New(newWs)

	a.mu.Lock()
	oldWatcher := a.wt
	a.ws = newWs
	a.wt = newWatcher
	a.gm = newGit
	a.missingLastWorkspace = ""
	if a.appConfig != nil {
		_ = a.appConfig.SetLastWorkspace(absPath)
	}
	ctx := a.ctx
	a.mu.Unlock()

	if oldWatcher != nil {
		_ = oldWatcher.Close()
	}

	if newWatcher != nil {
		go a.watchEvents(newWatcher)
	}

	if ctx != nil {
		wailsRuntime.EventsEmit(ctx, "tree_changed")
	}

	return newWs.BuildTree()
}

// GetRecentWorkspaces returns previously opened workspaces
func (a *App) GetRecentWorkspaces() []string {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.appConfig != nil && len(a.appConfig.RecentWorkspaces) > 0 {
		out := make([]string, len(a.appConfig.RecentWorkspaces))
		copy(out, a.appConfig.RecentWorkspaces)
		return out
	}
	return []string{}
}

// Search scans text files in the workspace for query string
func (a *App) Search(query string) ([]search.SearchResult, error) {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.ws == nil {
		return []search.SearchResult{}, nil
	}
	return search.SearchContent(a.ws, query)
}

// GetGitStatus returns git repository status for active workspace
func (a *App) GetGitStatus() (*git.GitStatus, error) {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.gm == nil {
		return &git.GitStatus{IsRepo: false}, nil
	}
	return a.gm.Status()
}

// GitCommit creates a commit with the staged changes
func (a *App) GitCommit(message string) error {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.gm == nil {
		return fmt.Errorf("git not initialized")
	}
	return a.gm.Commit(message)
}

// GitPush pushes committed changes to remote
func (a *App) GitPush() error {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.gm == nil {
		return fmt.Errorf("git not initialized")
	}
	return a.gm.Push()
}

// GitPull pulls changes from remote
func (a *App) GitPull() error {
	a.mu.RLock()
	gm := a.gm
	a.mu.RUnlock()
	if gm == nil {
		return fmt.Errorf("git not initialized")
	}
	if err := gm.Pull(); err != nil {
		return err
	}
	if a.ctx != nil {
		wailsRuntime.EventsEmit(a.ctx, "tree_changed")
	}
	return nil
}

// GitClone clones a repository URL into the open workspace folder or a subfolder
func (a *App) GitClone(repoURL string, intoSubfolder bool) (string, error) {
	a.mu.RLock()
	gm := a.gm
	currentRoot := ""
	if a.ws != nil {
		currentRoot = a.ws.Root
	}
	a.mu.RUnlock()

	if gm == nil {
		return "", fmt.Errorf("git not initialized")
	}

	clonedDir, err := gm.Clone(repoURL, intoSubfolder)
	if err != nil {
		return "", err
	}

	if clonedDir != currentRoot {
		if _, err := a.SwitchWorkspace(clonedDir); err != nil {
			return clonedDir, err
		}
	} else if a.ctx != nil {
		wailsRuntime.EventsEmit(a.ctx, "tree_changed")
	}
	return clonedDir, nil
}

// GitSetRemote sets or adds the origin remote URL for the active repository
func (a *App) GitSetRemote(remoteURL string) error {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.gm == nil {
		return fmt.Errorf("git not initialized")
	}
	return a.gm.SetRemoteURL(remoteURL)
}

// GetGitHistory returns the read-only commit graph, branches, and tags
func (a *App) GetGitHistory(limit int) (*git.GitHistory, error) {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.gm == nil {
		return &git.GitHistory{
			Commits:  []git.GitCommitNode{},
			Branches: []string{},
			Tags:     []string{},
		}, nil
	}
	return a.gm.History(limit)
}

// GetGitCommitDetail returns full commit message and changed files for a commit hash
func (a *App) GetGitCommitDetail(hash string) (*git.GitCommitDetail, error) {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.gm == nil {
		return nil, fmt.Errorf("git not initialized")
	}
	return a.gm.CommitDetail(hash)
}

// UploadImage saves a base64 encoded image to the assets folder
func (a *App) UploadImage(filename string, base64Data string) (string, error) {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.ws == nil {
		return "", fmt.Errorf("no workspace open")
	}
	data, err := base64.StdEncoding.DecodeString(base64Data)
	if err != nil {
		return "", fmt.Errorf("failed to decode base64 image: %w", err)
	}
	return a.ws.SaveImage(filename, bytes.NewReader(data))
}

// AssetHandler serves static files from the active workspace (such as images in assets/)
func (a *App) AssetHandler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		a.mu.RLock()
		wsRoot := ""
		if a.ws != nil {
			wsRoot = a.ws.Root
		}
		a.mu.RUnlock()

		if wsRoot == "" {
			http.NotFound(w, r)
			return
		}

		cleanPath := filepath.Clean(strings.TrimPrefix(r.URL.Path, "/"))
		targetFile := filepath.Join(wsRoot, cleanPath)

		// Prevent path traversal (including sibling-prefix directories)
		relCheck, err := filepath.Rel(wsRoot, targetFile)
		if err != nil || relCheck == ".." || strings.HasPrefix(relCheck, ".."+string(os.PathSeparator)) {
			http.Error(w, "Forbidden", http.StatusForbidden)
			return
		}

		fi, err := os.Stat(targetFile)
		if err != nil || fi.IsDir() {
			http.NotFound(w, r)
			return
		}

		http.ServeFile(w, r, targetFile)
	})
}

// OpenFileDialog prompts the user to select an existing file
func (a *App) OpenFileDialog(title string) (string, error) {
	if a.ctx == nil {
		return "", fmt.Errorf("app context not initialized")
	}
	a.mu.RLock()
	defaultDir := ""
	if a.ws != nil {
		defaultDir = a.ws.Root
	}
	a.mu.RUnlock()
	if defaultDir == "" {
		defaultDir = defaultBrowseDirectory()
	}
	if title == "" {
		title = "Open File"
	}
	return wailsRuntime.OpenFileDialog(a.ctx, wailsRuntime.OpenDialogOptions{
		Title:            title,
		DefaultDirectory: defaultDir,
		Filters: []wailsRuntime.FileFilter{
			{
				DisplayName: "Notes & Diagrams (*.md;*.markdown;*.txt;*.mmd;*.mermaid;*.excalidraw)",
				Pattern:     "*.md;*.markdown;*.txt;*.mmd;*.mermaid;*.excalidraw",
			},
			{
				DisplayName: "Markdown Files (*.md;*.markdown;*.txt)",
				Pattern:     "*.md;*.markdown;*.txt",
			},
			{
				DisplayName: "Mermaid Diagrams (*.mmd;*.mermaid)",
				Pattern:     "*.mmd;*.mermaid",
			},
			{
				DisplayName: "Excalidraw Drawings (*.excalidraw;*.excalidraw.md)",
				Pattern:     "*.excalidraw;*.excalidraw.md",
			},
			{
				DisplayName: "All Files (*.*)",
				Pattern:     "*.*",
			},
		},
	})
}

// SaveFileDialog prompts the user to pick a location and name to save a file
func (a *App) SaveFileDialog(title, defaultFilename string) (string, error) {
	if a.ctx == nil {
		return "", fmt.Errorf("app context not initialized")
	}
	a.mu.RLock()
	defaultDir := ""
	if a.ws != nil {
		defaultDir = a.ws.Root
	}
	a.mu.RUnlock()
	if defaultDir == "" {
		defaultDir = defaultBrowseDirectory()
	}
	if title == "" {
		title = "Save File As"
	}
	lowerName := strings.ToLower(defaultFilename)
	var filters []wailsRuntime.FileFilter
	switch {
	case strings.HasSuffix(lowerName, ".svg"):
		filters = []wailsRuntime.FileFilter{
			{DisplayName: "SVG Image (*.svg)", Pattern: "*.svg"},
			{DisplayName: "All Files (*.*)", Pattern: "*.*"},
		}
	case strings.HasSuffix(lowerName, ".png"):
		filters = []wailsRuntime.FileFilter{
			{DisplayName: "PNG Image (*.png)", Pattern: "*.png"},
			{DisplayName: "All Files (*.*)", Pattern: "*.*"},
		}
	case strings.HasSuffix(lowerName, ".mmd") || strings.HasSuffix(lowerName, ".mermaid"):
		filters = []wailsRuntime.FileFilter{
			{DisplayName: "Mermaid Diagrams (*.mmd;*.mermaid)", Pattern: "*.mmd;*.mermaid"},
			{DisplayName: "All Files (*.*)", Pattern: "*.*"},
		}
	case strings.HasSuffix(lowerName, ".excalidraw.md"):
		filters = []wailsRuntime.FileFilter{
			{DisplayName: "Obsidian Excalidraw (*.excalidraw.md)", Pattern: "*.excalidraw.md"},
			{DisplayName: "Excalidraw Drawings (*.excalidraw)", Pattern: "*.excalidraw"},
			{DisplayName: "All Files (*.*)", Pattern: "*.*"},
		}
	case strings.HasSuffix(lowerName, ".excalidraw"):
		filters = []wailsRuntime.FileFilter{
			{DisplayName: "Excalidraw Drawings (*.excalidraw)", Pattern: "*.excalidraw"},
			{DisplayName: "All Files (*.*)", Pattern: "*.*"},
		}
	default:
		filters = []wailsRuntime.FileFilter{
			{DisplayName: "Markdown Files (*.md)", Pattern: "*.md"},
			{DisplayName: "Mermaid Diagrams (*.mmd;*.mermaid)", Pattern: "*.mmd;*.mermaid"},
			{DisplayName: "Excalidraw Drawings (*.excalidraw)", Pattern: "*.excalidraw"},
			{DisplayName: "All Files (*.*)", Pattern: "*.*"},
		}
	}
	return wailsRuntime.SaveFileDialog(a.ctx, wailsRuntime.SaveDialogOptions{
		Title:            title,
		DefaultDirectory: defaultDir,
		DefaultFilename:  defaultFilename,
		Filters:          filters,
	})
}

// SaveFileAs writes content to any destination path chosen by the user
func (a *App) SaveFileAs(targetPath, content string) error {
	a.mu.RLock()
	defer a.mu.RUnlock()

	dir := filepath.Dir(targetPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	return os.WriteFile(targetPath, []byte(content), 0644)
}

// SaveBase64FileAs decodes base64 binary data (e.g. exported PNG) and writes it to targetPath
func (a *App) SaveBase64FileAs(targetPath, base64Data string) error {
	a.mu.RLock()
	defer a.mu.RUnlock()

	data, err := base64.StdEncoding.DecodeString(base64Data)
	if err != nil {
		return fmt.Errorf("failed to decode base64 file data: %w", err)
	}
	dir := filepath.Dir(targetPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	return os.WriteFile(targetPath, data, 0644)
}

// CopyPNGToClipboard decodes base64 PNG data and writes the image directly to the OS clipboard.
func (a *App) CopyPNGToClipboard(base64Data string) error {
	data, err := base64.StdEncoding.DecodeString(base64Data)
	if err != nil {
		return fmt.Errorf("failed to decode base64 PNG data: %w", err)
	}
	return clipboard.CopyPNG(data)
}

// SetWindowTitle dynamically updates the native desktop window title
func (a *App) SetWindowTitle(title string) {
	if a.ctx != nil {
		wailsRuntime.WindowSetTitle(a.ctx, title)
	}
}

// OpenURL opens a validated http/https/mailto URL in the user's default browser.
// Uses pkg/browser directly (ShellExecute on Windows, xdg-open on Linux — no shell)
// so valid URLs containing $, (), ~, or ; (e.g. Workday, Wikipedia) open cleanly.
func (a *App) OpenURL(targetURL string) {
	raw := strings.TrimSpace(targetURL)
	if raw == "" || strings.ContainsAny(raw, "\x00\r\n") {
		return
	}
	u, err := url.Parse(raw)
	if err != nil {
		return
	}
	scheme := strings.ToLower(u.Scheme)
	switch scheme {
	case "http", "https":
		if u.Host == "" {
			return
		}
	case "mailto":
		if u.Opaque == "" && u.Path == "" {
			return
		}
	default:
		return
	}

	if err := browser.OpenURL(u.String()); err != nil {
		log.Printf("OpenURL failed for %s: %v", u.String(), err)
	}
}

func stripSurroundingDelimiters(raw string) string {
	s := strings.TrimSpace(raw)
	if len(s) >= 2 {
		first, last := s[0], s[len(s)-1]
		if (first == '"' && last == '"') || (first == '\'' && last == '\'') || (first == '<' && last == '>') {
			return strings.TrimSpace(s[1 : len(s)-1])
		}
	}
	return s
}

func isASCIIAlpha(b byte) bool {
	return (b >= 'a' && b <= 'z') || (b >= 'A' && b <= 'Z')
}

func isWindowsDriveAbs(p string) bool {
	return len(p) >= 3 && isASCIIAlpha(p[0]) && p[1] == ':' && (p[2] == '\\' || p[2] == '/')
}

func isWindowsUNCAbs(p string) bool {
	return strings.HasPrefix(p, `\\`)
}

func cleanWindowsPath(p string) string {
	replaced := strings.ReplaceAll(p, "/", `\`)
	isUNC := strings.HasPrefix(replaced, `\\`)
	var prefix string
	rest := replaced
	if isUNC {
		prefix = `\\`
		rest = strings.TrimLeft(replaced, `\`)
	} else if len(replaced) >= 2 && isASCIIAlpha(replaced[0]) && replaced[1] == ':' {
		prefix = replaced[:2] + `\`
		rest = strings.TrimLeft(replaced[2:], `\`)
	}

	var stack []string
	for _, seg := range strings.Split(rest, `\`) {
		if seg == "" || seg == "." {
			continue
		}
		if seg == ".." {
			if len(stack) > 0 && (isUNC || !isWindowsDriveAbs(prefix) || len(stack) > 0) {
				stack = stack[:len(stack)-1]
			}
			continue
		}
		stack = append(stack, seg)
	}
	if prefix != "" {
		if isUNC && len(stack) > 0 {
			return prefix + strings.Join(stack, `\`)
		}
		return prefix + strings.Join(stack, `\`)
	}
	return strings.Join(stack, `\`)
}

// resolveLocalTargetPath resolves a local file link (file:// URI, absolute OS/Windows/UNC path,
// or workspace-relative path) safely. Relative paths are restricted to the open workspace root.
func resolveLocalTargetPath(rawTarget string, ws *workspace.Workspace, goos string) (string, error) {
	cleaned := stripSurroundingDelimiters(rawTarget)
	if cleaned == "" || strings.ContainsAny(cleaned, "\x00\r\n") {
		return "", fmt.Errorf("invalid path")
	}

	if strings.HasPrefix(strings.ToLower(cleaned), "file://") {
		u, err := url.Parse(cleaned)
		if err != nil {
			return "", fmt.Errorf("invalid file URI: %w", err)
		}
		decodedPath := u.Path
		if goos == "windows" {
			if u.Host != "" && !strings.EqualFold(u.Host, "localhost") {
				return cleanWindowsPath(`\\` + u.Host + decodedPath), nil
			}
			if len(decodedPath) >= 3 && decodedPath[0] == '/' && isASCIIAlpha(decodedPath[1]) && decodedPath[2] == ':' {
				decodedPath = decodedPath[1:]
			}
			return cleanWindowsPath(decodedPath), nil
		}
		if decodedPath == "" {
			return "", fmt.Errorf("invalid file URI: empty path")
		}
		return filepath.Clean(decodedPath), nil
	}

	if isWindowsDriveAbs(cleaned) || isWindowsUNCAbs(cleaned) {
		if goos == "windows" {
			return cleanWindowsPath(cleaned), nil
		}
		return cleaned, nil
	}
	if filepath.IsAbs(cleaned) {
		return filepath.Clean(cleaned), nil
	}

	if ws == nil {
		return "", fmt.Errorf("no workspace open")
	}
	return ws.ResolvePath(cleaned)
}

// OpenWithDefaultApp opens a workspace file or local path using the operating system's default application
func (a *App) OpenWithDefaultApp(relPath string) error {
	a.mu.RLock()
	ws := a.ws
	a.mu.RUnlock()

	absPath, err := resolveLocalTargetPath(relPath, ws, runtime.GOOS)
	if err != nil {
		return err
	}

	if _, err := os.Stat(absPath); err != nil {
		return fmt.Errorf("file does not exist: %w", err)
	}

	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		// rundll32 avoids flashing a console window and handles spaces cleanly
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", absPath)
	case "darwin":
		cmd = exec.Command("open", absPath)
	default:
		cmd = exec.Command("xdg-open", absPath)
	}

	if err := cmd.Start(); err != nil {
		return err
	}
	go func() {
		_ = cmd.Wait()
	}()
	return nil
}

// RevealInFileManager opens the native OS file manager and highlights the given workspace or local path
func (a *App) RevealInFileManager(relPath string) error {
	a.mu.RLock()
	ws := a.ws
	a.mu.RUnlock()

	absPath, err := resolveLocalTargetPath(relPath, ws, runtime.GOOS)
	if err != nil {
		return err
	}
	return workspace.RevealInFileManager(absPath)
}

// GetBookmarks reads pinned notes and bookmark groups from .agy/bookmarks.json.
func (a *App) GetBookmarks() (*workspace.BookmarksData, error) {
	a.mu.RLock()
	ws := a.ws
	a.mu.RUnlock()
	if ws == nil {
		return workspace.NormalizeBookmarksData(nil), nil
	}
	return ws.LoadBookmarks()
}

// SaveBookmarks atomically writes pinned notes and bookmark groups to .agy/bookmarks.json.
func (a *App) SaveBookmarks(data workspace.BookmarksData) error {
	a.mu.RLock()
	ws := a.ws
	a.mu.RUnlock()
	if ws == nil {
		return fmt.Errorf("no workspace open")
	}
	return ws.SaveBookmarks(&data)
}

// QuitApp saves window geometry and closes the desktop application
func (a *App) QuitApp() {
	if a.ctx != nil {
		a.saveWindowState(a.ctx)
		wailsRuntime.Quit(a.ctx)
	}
}

// CheckForUpdate queries GitHub Releases for a newer version of AGY Markdown Editor
func (a *App) CheckForUpdate() (*updater.UpdateInfo, error) {
	return updater.CheckForUpdate()
}

// InstallUpdate downloads the latest release binary, replaces the running executable, and restarts
func (a *App) InstallUpdate(downloadURL string) error {
	exePath, err := updater.DownloadAndInstall(downloadURL, func(percent int, downloaded, total int64) {
		if a.ctx != nil {
			wailsRuntime.EventsEmit(a.ctx, "update_progress", map[string]interface{}{
				"percent":    percent,
				"downloaded": downloaded,
				"total":      total,
			})
		}
	})
	if err != nil {
		return err
	}

	// Launch the updated binary and quit the current process
	cmd := exec.Command(exePath)
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("update installed, but automatic restart failed (please reopen manually): %w", err)
	}

	if a.ctx != nil {
		wailsRuntime.Quit(a.ctx)
	}
	return nil
}

func (a *App) calendarManager() *calendar.Manager {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cal == nil {
		a.cal = calendar.NewManager()
	}
	return a.cal
}

func (a *App) ensureConfig() *config.AppConfig {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.appConfig == nil {
		cfg, _ := config.LoadConfig()
		a.appConfig = cfg
	}
	return a.appConfig
}

func parseCalendarWindow(startISO, endISO string) (time.Time, time.Time) {
	now := time.Now()
	rangeStart := time.Date(now.Year(), now.Month()-3, 1, 0, 0, 0, 0, time.Local)
	rangeEnd := time.Date(now.Year(), now.Month()+7, 0, 23, 59, 59, 0, time.Local)

	if s := strings.TrimSpace(startISO); s != "" {
		if t, err := time.Parse(time.RFC3339, s); err == nil {
			rangeStart = t
		} else if t, err := time.ParseInLocation("2006-01-02", s, time.Local); err == nil {
			rangeStart = t
		}
	}
	if e := strings.TrimSpace(endISO); e != "" {
		if t, err := time.Parse(time.RFC3339, e); err == nil {
			rangeEnd = t
		} else if t, err := time.ParseInLocation("2006-01-02", e, time.Local); err == nil {
			rangeEnd = time.Date(t.Year(), t.Month(), t.Day(), 23, 59, 59, 0, time.Local)
		}
	}
	if rangeEnd.Before(rangeStart) {
		rangeEnd = rangeStart.AddDate(0, 6, 0)
	}
	return rangeStart, rangeEnd
}

// GetCalendarSources returns the globally persisted list of iCal calendar sources.
func (a *App) GetCalendarSources() []config.CalendarSource {
	cfg := a.ensureConfig()
	a.mu.RLock()
	defer a.mu.RUnlock()
	if cfg == nil || len(cfg.Calendars) == 0 {
		return []config.CalendarSource{}
	}
	out := make([]config.CalendarSource, len(cfg.Calendars))
	copy(out, cfg.Calendars)
	return out
}

// SaveCalendarSources validates and persists the global list of iCal calendar sources.
func (a *App) SaveCalendarSources(sources []config.CalendarSource) error {
	cleaned := make([]config.CalendarSource, 0, len(sources))
	for _, s := range sources {
		id := strings.TrimSpace(s.ID)
		name := strings.TrimSpace(s.Name)
		loc := strings.TrimSpace(s.Location)
		kind := strings.ToLower(strings.TrimSpace(s.Kind))
		if kind != "file" {
			kind = "url"
		}
		if id == "" || loc == "" {
			continue
		}
		if name == "" {
			name = "Calendar"
		}
		color := strings.TrimSpace(s.Color)
		if color == "" {
			color = "#3b82f6"
		}
		cleaned = append(cleaned, config.CalendarSource{
			ID:       id,
			Name:     name,
			Kind:     kind,
			Location: loc,
			Color:    color,
			Enabled:  s.Enabled,
			Email:    strings.TrimSpace(s.Email),
		})
	}

	cfg := a.ensureConfig()
	a.mu.Lock()
	defer a.mu.Unlock()
	if cfg == nil {
		return fmt.Errorf("app config not available")
	}
	return cfg.SetCalendars(cleaned)
}

// SelectICSFileDialog opens a native OS file picker filtered to iCal (.ics) files.
func (a *App) SelectICSFileDialog() (string, error) {
	if a.ctx == nil {
		return "", fmt.Errorf("app context not initialized")
	}
	defaultDir := defaultBrowseDirectory()
	return wailsRuntime.OpenFileDialog(a.ctx, wailsRuntime.OpenDialogOptions{
		Title:            "Select iCal (.ics) File",
		DefaultDirectory: defaultDir,
		Filters: []wailsRuntime.FileFilter{
			{
				DisplayName: "iCalendar Files (*.ics;*.ical;*.ifb)",
				Pattern:     "*.ics;*.ical;*.ifb",
			},
			{
				DisplayName: "All Files (*.*)",
				Pattern:     "*.*",
			},
		},
	})
}

// GetCachedCalendarEvents loads calendar events immediately from local disk cache and local .ics files.
func (a *App) GetCachedCalendarEvents(startISO, endISO string) (*calendar.SyncResult, error) {
	sources := a.GetCalendarSources()
	rangeStart, rangeEnd := parseCalendarWindow(startISO, endISO)
	return a.calendarManager().LoadCached(sources, rangeStart, rangeEnd), nil
}

// SyncCalendars fetches all enabled remote .ics feeds and reads local .ics files,
// updating the local disk cache and falling back to cache when offline.
func (a *App) SyncCalendars(startISO, endISO string) (*calendar.SyncResult, error) {
	sources := a.GetCalendarSources()
	rangeStart, rangeEnd := parseCalendarWindow(startISO, endISO)
	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	return a.calendarManager().Sync(ctx, sources, rangeStart, rangeEnd), nil
}

// TestCalendarSource checks whether a single remote URL or local .ics file is reachable and valid,
// returning the number of events found within a 1-year window around today.
func (a *App) TestCalendarSource(src config.CalendarSource) (int, error) {
	kind := strings.ToLower(strings.TrimSpace(src.Kind))
	loc := strings.TrimSpace(src.Location)
	if loc == "" {
		return 0, fmt.Errorf("enter a calendar URL or file path")
	}

	var icsData string
	var err error
	if kind == "file" {
		path := expandHomePath(loc)
		raw, readErr := os.ReadFile(path)
		if readErr != nil {
			return 0, fmt.Errorf("could not read file: %w", readErr)
		}
		icsData = string(raw)
		if !strings.Contains(strings.ToUpper(icsData), "BEGIN:VCALENDAR") {
			return 0, fmt.Errorf("file does not appear to be a valid iCal (.ics) file")
		}
	} else {
		ctx := a.ctx
		if ctx == nil {
			ctx = context.Background()
		}
		icsData, err = a.calendarManager().FetchRemoteICS(ctx, loc)
		if err != nil {
			return 0, err
		}
	}

	now := time.Now()
	rangeStart := now.AddDate(0, -6, 0)
	rangeEnd := now.AddDate(0, 6, 0)
	testSrc := src
	if testSrc.ID == "" {
		testSrc.ID = "test"
	}
	events, err := calendar.ParseICS(icsData, testSrc, rangeStart, rangeEnd, time.Local)
	if err != nil {
		return 0, err
	}
	return len(events), nil
}

// EnsureCalendarNote creates a Markdown note at relPath inside the active workspace if it does not
// already exist. If the file already exists, it returns Created=false without overwriting it.
func (a *App) EnsureCalendarNote(relPath string, content string) (*CalendarNoteResult, error) {
	a.mu.RLock()
	ws := a.ws
	ctx := a.ctx
	a.mu.RUnlock()

	if ws == nil {
		return nil, fmt.Errorf("no workspace open")
	}

	normalized := strings.ReplaceAll(strings.TrimSpace(relPath), "\\", "/")
	normalized = strings.TrimLeft(normalized, "/")
	if normalized == "" {
		return nil, fmt.Errorf("note path cannot be empty")
	}
	cleanRel := filepath.Clean(filepath.FromSlash(normalized))
	if filepath.IsAbs(cleanRel) || cleanRel == "." || cleanRel == ".." || strings.HasPrefix(cleanRel, ".."+string(os.PathSeparator)) {
		return nil, fmt.Errorf("invalid note path outside workspace")
	}

	absPath := filepath.Join(ws.Root, cleanRel)
	relCheck, err := filepath.Rel(ws.Root, absPath)
	if err != nil || relCheck == ".." || strings.HasPrefix(relCheck, ".."+string(os.PathSeparator)) {
		return nil, fmt.Errorf("invalid note path outside workspace")
	}

	slashRel := filepath.ToSlash(cleanRel)
	if fi, err := os.Stat(absPath); err == nil {
		if fi.IsDir() {
			return nil, fmt.Errorf("target path %q is a directory", slashRel)
		}
		return &CalendarNoteResult{
			Path:    slashRel,
			Created: false,
		}, nil
	}

	if err := os.MkdirAll(filepath.Dir(absPath), 0755); err != nil {
		return nil, fmt.Errorf("failed to create target folder: %w", err)
	}
	if err := os.WriteFile(absPath, []byte(content), 0644); err != nil {
		return nil, fmt.Errorf("failed to write note: %w", err)
	}
	if ctx != nil {
		wailsRuntime.EventsEmit(ctx, "tree_changed")
	}

	return &CalendarNoteResult{
		Path:    slashRel,
		Created: true,
	}, nil
}

// GetPeopleIndex scans the workspace's People folder and all Markdown notes to return
// the people directory, task/mention counts, and relationship graph.
func (a *App) GetPeopleIndex(peopleFolder string) (*people.PeopleIndex, error) {
	a.mu.RLock()
	ws := a.ws
	a.mu.RUnlock()

	idx, _, err := people.BuildIndex(ws, peopleFolder)
	return idx, err
}

// GetPersonDetail returns profile metadata, backlinks, action items, and co-mentions for one person.
func (a *App) GetPersonDetail(peopleFolder string, personPath string) (*people.PersonDetail, error) {
	a.mu.RLock()
	ws := a.ws
	a.mu.RUnlock()

	_, details, err := people.BuildIndex(ws, peopleFolder)
	if err != nil {
		return nil, err
	}
	cleanTarget := strings.ReplaceAll(strings.TrimSpace(personPath), "\\", "/")
	if det, ok := details[cleanTarget]; ok {
		return det, nil
	}
	for k, det := range details {
		if strings.EqualFold(k, cleanTarget) {
			return det, nil
		}
	}
	return nil, fmt.Errorf("person not found: %s", cleanTarget)
}

// CreatePerson creates a new Markdown profile inside the configured People folder.
func (a *App) CreatePerson(peopleFolder string, input people.PersonInput) (*people.Person, error) {
	a.mu.RLock()
	ws := a.ws
	ctx := a.ctx
	a.mu.RUnlock()

	p, err := people.CreatePerson(ws, peopleFolder, input)
	if err != nil {
		return nil, err
	}
	if ctx != nil {
		wailsRuntime.EventsEmit(ctx, "tree_changed")
	}
	return p, nil
}

// UpdatePersonMetadata updates a person profile's YAML frontmatter while keeping the body intact.
func (a *App) UpdatePersonMetadata(personPath string, input people.PersonInput) (*people.Person, error) {
	a.mu.RLock()
	ws := a.ws
	ctx := a.ctx
	a.mu.RUnlock()

	p, err := people.UpdatePersonMetadata(ws, personPath, input)
	if err != nil {
		return nil, err
	}
	if ctx != nil {
		wailsRuntime.EventsEmit(ctx, "file_changed", p.Path)
	}
	return p, nil
}

// TogglePersonTask flips a Markdown task checkbox on the specified 1-based line of a note.
func (a *App) TogglePersonTask(notePath string, lineNumber int) (bool, error) {
	a.mu.RLock()
	ws := a.ws
	a.mu.RUnlock()

	return people.ToggleTaskLine(ws, notePath, lineNumber)
}

// GetTasksIndex scans workspace Markdown notes (excluding configured folders) and returns
// all Markdown tasks with parsed metadata, sub-task hierarchy, and summary counts.
func (a *App) GetTasksIndex(peopleFolder string, excludedFolders []string) (*tasks.TasksIndex, error) {
	a.mu.RLock()
	ws := a.ws
	a.mu.RUnlock()

	return tasks.BuildIndex(ws, peopleFolder, excludedFolders)
}

// ToggleTask flips a Markdown task checkbox on the specified 1-based line of any workspace note.
func (a *App) ToggleTask(notePath string, lineNumber int) (bool, error) {
	a.mu.RLock()
	ws := a.ws
	a.mu.RUnlock()

	return people.ToggleTaskLine(ws, notePath, lineNumber)
}

// UpdateTaskDueDate sets, edits, or clears a task's due date on the specified 1-based line.
func (a *App) UpdateTaskDueDate(notePath string, lineNumber int, dueDate string, preferredFormat string) (string, error) {
	a.mu.RLock()
	ws := a.ws
	a.mu.RUnlock()

	return tasks.UpdateTaskDueDate(ws, notePath, lineNumber, dueDate, preferredFormat)
}

