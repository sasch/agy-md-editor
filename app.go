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

	"github.com/pkg/browser"
	"github.com/sasch/agy-md-editor/internal/clipboard"
	"github.com/sasch/agy-md-editor/internal/config"
	"github.com/sasch/agy-md-editor/internal/git"
	"github.com/sasch/agy-md-editor/internal/search"
	"github.com/sasch/agy-md-editor/internal/updater"
	"github.com/sasch/agy-md-editor/internal/watcher"
	"github.com/sasch/agy-md-editor/internal/workspace"
	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// App struct manages the core desktop application lifecycle and backend API
type App struct {
	ctx       context.Context
	mu        sync.RWMutex
	ws        *workspace.Workspace
	wt        *watcher.Watcher
	gm        *git.Manager
	appConfig *config.AppConfig
}

// NewApp creates a new App application struct
func NewApp() *App {
	return &App{}
}

// startup is called when the app starts. The context is saved
// so we can call the runtime methods.
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx

	// Clean up leftover .old binary from a previous Windows self-update
	updater.CleanupOldBinary()

	cfg, _ := config.LoadConfig()
	a.appConfig = cfg

	// Initial workspace: CLI arg > LastWorkspace > current working dir
	workspacePath := ""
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

	if workspacePath == "" {
		if cfg != nil && cfg.LastWorkspace != "" {
			if fi, err := os.Stat(cfg.LastWorkspace); err == nil && fi.IsDir() {
				workspacePath = cfg.LastWorkspace
			}
		}
		if workspacePath == "" {
			workspacePath = "."
		}
	}

	ws, err := workspace.New(workspacePath)
	if err != nil {
		log.Printf("Error initializing workspace at %s: %v", workspacePath, err)
		ws, err = workspace.New(".")
		if err != nil {
			log.Printf("Fatal: could not initialize fallback workspace: %v", err)
			return
		}
	}

	a.mu.Lock()
	a.ws = ws
	a.gm = git.New(ws)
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
		return map[string]string{"root": "", "name": "Workspace"}
	}
	return map[string]string{
		"root": a.ws.Root,
		"name": filepath.Base(a.ws.Root),
	}
}

// GetTree returns the recursive FileNode hierarchy
func (a *App) GetTree() (*workspace.FileNode, error) {
	a.mu.RLock()
	defer a.mu.RUnlock()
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
	return a.ws.WriteFile(path, content)
}

// CreateItem creates a new file or directory inside the workspace
func (a *App) CreateItem(path string, isDir bool) error {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return a.ws.CreateItem(path, isDir)
}

// RenameItem moves or renames a file or directory inside the workspace and updates affected Markdown links
func (a *App) RenameItem(oldPath string, newPath string) (*workspace.MoveResult, error) {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return a.ws.RenameItem(oldPath, newPath)
}

// DeleteItem moves a file or directory to system trash
func (a *App) DeleteItem(path string) error {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return a.ws.DeleteItem(path)
}

// SelectWorkspaceDialog opens the native OS directory chooser window
func (a *App) SelectWorkspaceDialog() (string, error) {
	a.mu.RLock()
	defaultDir := a.ws.Root
	a.mu.RUnlock()

	dir, err := wailsRuntime.OpenDirectoryDialog(a.ctx, wailsRuntime.OpenDialogOptions{
		Title:            "Select Workspace Folder",
		DefaultDirectory: defaultDir,
	})
	if err != nil {
		return "", err
	}
	return dir, nil
}

// SwitchWorkspace switches the active workspace and re-initializes watcher & git
func (a *App) SwitchWorkspace(targetPath string) (*workspace.FileNode, error) {
	cleanPath := strings.TrimSpace(targetPath)
	if cleanPath == "~" || strings.HasPrefix(cleanPath, "~/") || strings.HasPrefix(cleanPath, `~\`) {
		if home, err := os.UserHomeDir(); err == nil {
			if cleanPath == "~" {
				cleanPath = home
			} else {
				cleanPath = filepath.Join(home, cleanPath[2:])
			}
		}
	}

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

// ExecuteAgent invokes local AI agent CLI or simulation
func (a *App) ExecuteAgent(prompt, filePath, selection, target string) (string, error) {
	a.mu.RLock()
	wsRoot := ""
	if a.ws != nil {
		wsRoot = a.ws.Root
	}
	a.mu.RUnlock()

	fullPrompt := prompt
	if selection != "" {
		fullPrompt = fmt.Sprintf("Context from %s:\n```\n%s\n```\n\nTask: %s", filePath, selection, prompt)
	}

	if claudePath, err := exec.LookPath("claude"); err == nil && target == "claude" {
		cmd := exec.Command(claudePath, "-p", fullPrompt)
		cmd.Dir = wsRoot
		out, err := cmd.CombinedOutput()
		if err != nil {
			return fmt.Sprintf("Claude CLI returned error: %v\n%s", err, string(out)), nil
		}
		return string(out), nil
	}

	return fmt.Sprintf("Simulated AI response for note '%s':\n\nPrompt: %s\n\n(Tip: When 'claude' CLI is installed in PATH, this drawer directly streams live Claude CLI completions into your note!)", filePath, prompt), nil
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

// OpenWithDefaultApp opens a workspace file using the operating system's default application
func (a *App) OpenWithDefaultApp(relPath string) error {
	a.mu.RLock()
	wsRoot := ""
	if a.ws != nil {
		wsRoot = a.ws.Root
	}
	a.mu.RUnlock()

	targetPath := relPath
	if !filepath.IsAbs(relPath) && wsRoot != "" {
		targetPath = filepath.Join(wsRoot, filepath.Clean(relPath))
	}

	absPath, err := filepath.Abs(targetPath)
	if err != nil {
		return fmt.Errorf("invalid path: %w", err)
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

// QuitApp closes the desktop application
func (a *App) QuitApp() {
	if a.ctx != nil {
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

