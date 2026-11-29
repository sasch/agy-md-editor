package main

import (
	"crypto/rand"
	"embed"
	"encoding/hex"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"runtime"
	"syscall"

	"github.com/sasch/agy-md-editor/internal/api"
	"github.com/sasch/agy-md-editor/internal/config"
	"github.com/sasch/agy-md-editor/internal/git"
	"github.com/sasch/agy-md-editor/internal/watcher"
	"github.com/sasch/agy-md-editor/internal/workspace"
	"github.com/skip2/go-qrcode"
)

//go:embed all:dist
var embedFS embed.FS

func generateToken() string {
	bytes := make([]byte, 8)
	if _, err := rand.Read(bytes); err != nil {
		return "agy-secret"
	}
	return hex.EncodeToString(bytes)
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

func openBrowser(url string, appMode bool) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		if appMode {
			cmd = exec.Command("cmd", "/c", "start", "msedge", "--app="+url)
		} else {
			cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
		}
	case "darwin":
		cmd = exec.Command("open", url)
	default: // Linux
		if appMode {
			// Try chrome/chromium/brave/edge app mode
			for _, browser := range []string{"google-chrome", "chromium", "brave", "microsoft-edge"} {
				if path, err := exec.LookPath(browser); err == nil {
					cmd = exec.Command(path, "--app="+url)
					break
				}
			}
		}
		if cmd == nil {
			cmd = exec.Command("xdg-open", url)
		}
	}
	if cmd != nil {
		_ = cmd.Start()
	}
}

func main() {
	portFlag := flag.Int("port", 8080, "HTTP server port")
	listenFlag := flag.String("listen", "0.0.0.0", "Listen address (0.0.0.0 for LAN/mobile access)")
	tokenFlag := flag.String("token", "", "Access token (auto-generated if empty)")
	appFlag := flag.Bool("app", false, "Launch browser in standalone desktop app window")
	noBrowserFlag := flag.Bool("no-browser", false, "Do not auto-open browser on start")
	flag.Parse()

	appCfg, _ := config.LoadConfig()

	// Determine workspace directory: CLI argument > last workspace in config > current directory
	workspacePath := "."
	if flag.NArg() > 0 {
		workspacePath = flag.Arg(0)
	} else if appCfg.LastWorkspace != "" {
		if fi, err := os.Stat(appCfg.LastWorkspace); err == nil && fi.IsDir() {
			workspacePath = appCfg.LastWorkspace
		}
	}

	ws, err := workspace.New(workspacePath)
	if err != nil {
		log.Fatalf("Failed to initialize workspace at %s: %v", workspacePath, err)
	}

	// Persist last opened workspace
	if appCfg != nil {
		_ = appCfg.SetLastWorkspace(ws.Root)
	}

	token := *tokenFlag
	if token == "" {
		token = generateToken()
	}

	wt, err := watcher.New(ws)
	if err != nil {
		log.Printf("Warning: failed to start filesystem watcher: %v", err)
	} else {
		defer wt.Close()
	}

	gm := git.New(ws)

	cfg := api.ServerConfig{
		Port:      *portFlag,
		Token:     token,
		Workspace: ws,
		Watcher:   wt,
		Git:       gm,
		AppConfig: appCfg,
		EmbedFS:   embedFS,
	}

	srv := api.NewServer(cfg)

	addr := fmt.Sprintf("%s:%d", *listenFlag, *portFlag)
	localURL := fmt.Sprintf("http://localhost:%d/?token=%s", *portFlag, token)
	lanIP := getOutboundIP()
	mobileURL := fmt.Sprintf("http://%s:%d/?token=%s", lanIP, *portFlag, token)

	fmt.Println("==================================================================")
	fmt.Printf("🚀  AGY Markdown Editor Daemon running!\n")
	fmt.Printf("📂  Workspace:   %s\n", ws.Root)
	fmt.Printf("🖥️   Desktop URL: %s\n", localURL)
	fmt.Printf("📱  Mobile URL:  %s\n", mobileURL)
	fmt.Printf("🔑  Token:       %s\n", token)
	fmt.Println("==================================================================")

	// Print terminal QR Code for Android pairing
	fmt.Println("\n📲 Scan to connect Android / Mobile:")
	qr, err := qrcode.New(mobileURL, qrcode.Medium)
	if err == nil {
		fmt.Println(qr.ToSmallString(false))
	}

	if !*noBrowserFlag {
		go openBrowser(localURL, *appFlag)
	}

	httpServer := &http.Server{
		Addr:    addr,
		Handler: srv.Handler(),
	}

	// Graceful shutdown
	go func() {
		sigCh := make(chan os.Signal, 1)
		signal.Notify(sigCh, os.Interrupt, syscall.SIGTERM)
		<-sigCh
		fmt.Println("\nShutting down server...")
		_ = httpServer.Close()
		os.Exit(0)
	}()

	if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("Server error: %v", err)
	}
}
