package api

import (
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"

	"github.com/gorilla/websocket"
	"github.com/sasch/agy-md-editor/internal/config"
	"github.com/sasch/agy-md-editor/internal/git"
	"github.com/sasch/agy-md-editor/internal/search"
	"github.com/sasch/agy-md-editor/internal/watcher"
	"github.com/sasch/agy-md-editor/internal/workspace"
	"github.com/skip2/go-qrcode"
)

// ServerConfig configures the HTTP and WebSocket API server
type ServerConfig struct {
	Port      int
	Token     string
	Workspace *workspace.Workspace
	Watcher   *watcher.Watcher
	Git       *git.Manager
	AppConfig *config.AppConfig
	EmbedFS   embed.FS
}

type Server struct {
	cfg        ServerConfig
	cfgMu      sync.RWMutex
	upgrader   websocket.Upgrader
	clients    map[*websocket.Conn]bool
	clientsMu  sync.Mutex
	broadcast  chan watcher.WatchEvent
	distFS     fs.FS
}

func NewServer(cfg ServerConfig) *Server {
	// Sub-fs into dist
	sub, err := fs.Sub(cfg.EmbedFS, "dist")
	if err != nil {
		log.Printf("Warning: embed sub fs error: %v", err)
	}

	s := &Server{
		cfg: cfg,
		upgrader: websocket.Upgrader{
			CheckOrigin: func(r *http.Request) bool {
				return true // allow LAN / PWA mobile clients
			},
		},
		clients:   make(map[*websocket.Conn]bool),
		broadcast: make(chan watcher.WatchEvent, 50),
		distFS:    sub,
	}

	// Forward watcher events to WebSocket broadcast
	go func() {
		for evt := range cfg.Watcher.Events() {
			s.broadcastEvent(evt)
		}
	}()

	return s
}

func (s *Server) broadcastEvent(evt watcher.WatchEvent) {
	s.clientsMu.Lock()
	defer s.clientsMu.Unlock()

	data, err := json.Marshal(evt)
	if err != nil {
		return
	}

	for client := range s.clients {
		if err := client.WriteMessage(websocket.TextMessage, data); err != nil {
			client.Close()
			delete(s.clients, client)
		}
	}
}

// Auth middleware
func (s *Server) checkAuth(w http.ResponseWriter, r *http.Request) bool {
	if s.cfg.Token == "" {
		return true
	}
	// Check header or query
	token := r.Header.Get("X-Agy-Token")
	if token == "" {
		token = r.URL.Query().Get("token")
	}
	if token != s.cfg.Token {
		http.Error(w, "Unauthorized: invalid or missing token", http.StatusUnauthorized)
		return false
	}
	return true
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()

	// REST APIs
	mux.HandleFunc("/api/info", s.handleInfo)
	mux.HandleFunc("/api/workspace/tree", s.handleTree)
	mux.HandleFunc("/api/workspace/file", s.handleFile)
	mux.HandleFunc("/api/workspace/create", s.handleCreate)
	mux.HandleFunc("/api/workspace/rename", s.handleRename)
	mux.HandleFunc("/api/workspace/delete", s.handleDelete)
	mux.HandleFunc("/api/workspace/upload-image", s.handleUploadImage)
	mux.HandleFunc("/api/workspace/switch", s.handleSwitchWorkspace)
	mux.HandleFunc("/api/workspace/recent", s.handleRecentWorkspaces)
	mux.HandleFunc("/api/search", s.handleSearch)
	mux.HandleFunc("/api/git/status", s.handleGitStatus)
	mux.HandleFunc("/api/git/commit", s.handleGitCommit)
	mux.HandleFunc("/api/git/push", s.handleGitPush)
	mux.HandleFunc("/api/git/pull", s.handleGitPull)
	mux.HandleFunc("/api/agent/exec", s.handleAgentExec)
	mux.HandleFunc("/api/pairing/qr", s.handlePairingQR)
	mux.HandleFunc("/ws", s.handleWS)

	// Serve Frontend (dist) and Workspace files (assets/...)
	if s.distFS != nil {
		fileServer := http.FileServer(http.FS(s.distFS))
		mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
			path := strings.TrimPrefix(r.URL.Path, "/")
			if path == "" {
				path = "index.html"
			}
			// 1. Check if file exists in embedded frontend distFS (e.g. assets/index-*.js)
			if f, err := s.distFS.Open(path); err == nil {
				f.Close()
				fileServer.ServeHTTP(w, r)
				return
			}
			// 2. Check if file exists in workspace (e.g. assets/image.png)
			wsFile := filepath.Join(s.cfg.Workspace.Root, filepath.Clean(path))
			if fi, err := os.Stat(wsFile); err == nil && !fi.IsDir() {
				http.ServeFile(w, r, wsFile)
				return
			}
			// 3. Fallback to index.html for SPA client-side routing
			r.URL.Path = "/"
			fileServer.ServeHTTP(w, r)
		})
	}

	return mux
}

func getOutboundIP() string {
	conn, err := net.Dial("udp", "8.8.8.8:80")
	if err != nil {
		return "127.0.0.1"
	}
	defer conn.Close()
	localAddr := conn.LocalAddr().(*net.UDPAddr)
	return localAddr.IP.String()
}

func (s *Server) handleInfo(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}
	resp := map[string]interface{}{
		"workspace": s.cfg.Workspace.Root,
		"port":      s.cfg.Port,
		"lanIp":     getOutboundIP(),
		"token":     s.cfg.Token,
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

func (s *Server) handleTree(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}
	tree, err := s.cfg.Workspace.BuildTree()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(tree)
}

func (s *Server) handleFile(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}

	if r.Method == http.MethodGet {
		path := r.URL.Query().Get("path")
		if path == "" {
			http.Error(w, "missing path", http.StatusBadRequest)
			return
		}
		content, err := s.cfg.Workspace.ReadFile(path)
		if err != nil {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{"content": content})
		return
	}

	if r.Method == http.MethodPost {
		var req struct {
			Path    string `json:"path"`
			Content string `json:"content"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := s.cfg.Workspace.WriteFile(req.Path, req.Content); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusOK)
		return
	}

	http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
}

func (s *Server) handleCreate(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}
	var req struct {
		Path  string `json:"path"`
		IsDir bool   `json:"isDir"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if err := s.cfg.Workspace.CreateItem(req.Path, req.IsDir); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusCreated)
}

func (s *Server) handleRename(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}
	var req struct {
		OldPath string `json:"oldPath"`
		NewPath string `json:"newPath"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if err := s.cfg.Workspace.RenameItem(req.OldPath, req.NewPath); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (s *Server) handleDelete(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}
	var req struct {
		Path string `json:"path"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if err := s.cfg.Workspace.DeleteItem(req.Path); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (s *Server) handleUploadImage(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}
	file, header, err := r.FormFile("image")
	if err != nil {
		http.Error(w, "missing image file", http.StatusBadRequest)
		return
	}
	defer file.Close()

	relPath, err := s.cfg.Workspace.SaveImage(header.Filename, file)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]string{"path": relPath})
}

func (s *Server) handleSearch(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}
	q := r.URL.Query().Get("q")
	if q == "" {
		_ = json.NewEncoder(w).Encode([]search.SearchResult{})
		return
	}
	results, err := search.SearchContent(s.cfg.Workspace, q)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(results)
}

func (s *Server) handleGitStatus(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}
	status, err := s.cfg.Git.Status()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(status)
}

func (s *Server) handleGitCommit(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}
	var req struct {
		Message string `json:"message"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if err := s.cfg.Git.Commit(req.Message); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (s *Server) handleGitPush(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}
	if err := s.cfg.Git.Push(); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (s *Server) handleGitPull(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}
	if err := s.cfg.Git.Pull(); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (s *Server) handleAgentExec(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}
	var req struct {
		Prompt    string `json:"prompt"`
		FilePath  string `json:"filePath"`
		Selection string `json:"selection"`
		Target    string `json:"target"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	// Prepare prompt with context
	fullPrompt := req.Prompt
	if req.Selection != "" {
		fullPrompt = fmt.Sprintf("Context from %s:\n```\n%s\n```\n\nTask: %s", req.FilePath, req.Selection, req.Prompt)
	}

	var output string

	// Check if claude executable exists
	if claudePath, err := exec.LookPath("claude"); err == nil && req.Target == "claude" {
		cmd := exec.Command(claudePath, "-p", fullPrompt)
		cmd.Dir = s.cfg.Workspace.Root
		out, err := cmd.CombinedOutput()
		if err != nil {
			output = fmt.Sprintf("Claude CLI returned error: %v\n%s", err, string(out))
		} else {
			output = string(out)
		}
	} else {
		// Friendly simulation message if CLI tool isn't in PATH yet
		output = fmt.Sprintf("Simulated AI response for note '%s':\n\nPrompt: %s\n\n(Tip: When 'claude' CLI is installed in PATH, this drawer directly streams live Claude CLI completions into your note!)", req.FilePath, req.Prompt)
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]string{"output": output})
}

func (s *Server) handlePairingQR(w http.ResponseWriter, r *http.Request) {
	url := r.URL.Query().Get("url")
	if url == "" {
		http.Error(w, "missing url", http.StatusBadRequest)
		return
	}
	png, err := qrcode.Encode(url, qrcode.Medium, 256)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	_, _ = w.Write(png)
}

func (s *Server) handleWS(w http.ResponseWriter, r *http.Request) {
	conn, err := s.upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("WS upgrade error: %v", err)
		return
	}

	s.clientsMu.Lock()
	s.clients[conn] = true
	s.clientsMu.Unlock()

	defer func() {
		s.clientsMu.Lock()
		delete(s.clients, conn)
		s.clientsMu.Unlock()
		conn.Close()
	}()

	for {
		_, _, err := conn.ReadMessage()
		if err != nil {
			break
		}
	}
}

func (s *Server) handleRecentWorkspaces(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}
	s.cfgMu.RLock()
	recent := []string{}
	if s.cfg.AppConfig != nil {
		recent = s.cfg.AppConfig.RecentWorkspaces
	}
	s.cfgMu.RUnlock()

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{"recent": recent})
}

func (s *Server) handleSwitchWorkspace(w http.ResponseWriter, r *http.Request) {
	if !s.checkAuth(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req struct {
		Path string `json:"path"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	cleanPath := strings.TrimSpace(req.Path)
	if strings.HasPrefix(cleanPath, "~/") {
		if home, err := os.UserHomeDir(); err == nil {
			cleanPath = filepath.Join(home, cleanPath[2:])
		}
	}

	absPath, err := filepath.Abs(cleanPath)
	if err != nil {
		http.Error(w, "invalid path", http.StatusBadRequest)
		return
	}

	fi, err := os.Stat(absPath)
	if err != nil || !fi.IsDir() {
		http.Error(w, fmt.Sprintf("Directory does not exist: %s", absPath), http.StatusBadRequest)
		return
	}

	newWs, err := workspace.New(absPath)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	newWatcher, err := watcher.New(newWs)
	if err != nil {
		log.Printf("Warning: failed to start watcher on %s: %v", absPath, err)
	}

	newGit := git.New(newWs)

	s.cfgMu.Lock()
	if s.cfg.Watcher != nil {
		_ = s.cfg.Watcher.Close()
	}
	s.cfg.Workspace = newWs
	s.cfg.Watcher = newWatcher
	s.cfg.Git = newGit
	if s.cfg.AppConfig != nil {
		_ = s.cfg.AppConfig.SetLastWorkspace(absPath)
	}
	s.cfgMu.Unlock()

	// Forward events from new watcher
	if newWatcher != nil {
		go func() {
			for evt := range newWatcher.Events() {
				s.broadcastEvent(evt)
			}
		}()
	}

	// Broadcast tree change so all open windows update their file tree
	s.broadcastEvent(watcher.WatchEvent{
		Type: watcher.TreeChanged,
	})

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success":   true,
		"workspace": absPath,
	})
}
