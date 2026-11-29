# agy-md-editor

A fast, lightweight, and versatile cross-platform Markdown editor designed to work seamlessly both as a **standalone local desktop editor** and alongside **Antigravity** and **Claude CLI** on **Linux**, **Windows**, and **Android**.

---

## ✨ Features

- **🚀 100% Offline & Standalone**: Runs as a single native Go binary on your hard drive. Direct file access with zero mandatory cloud accounts.
- **📂 Workspace & File Tree**: Open any local directory as a workspace with a full file explorer.
- **📑 Multi-Tab Document Editing**: Open multiple notes simultaneously with dirty status indicators (`•`), tab switching, and middle-click closing.
- **⚡ Universal Search**:
  - **Quick File Open (`Ctrl+P`)**: Fuzzy-search over all workspace files to quickly open notes.
  - **Global Full-Text Search (`Ctrl+Shift+F`)**: High-performance backend search across all `.md` files in your workspace with line number snippets.
- **🔄 Live Synchronization & Conflict Protection**:
  - Watches local files via `fsnotify`.
  - When **Claude CLI**, **Antigravity**, or any external script modifies a file on disk, the editor live-reloads without overwriting your cursor position or unsaved edits.
- **🤖 Integrated AI Agent Drawer**:
  - Run **Claude CLI** (`claude -p "..."`) or Antigravity commands right from the editor sidebar against your active note.
  - One-click insertion of AI-generated content into your document.
- **📱 Android & Mobile PWA**:
  - Automatic QR code and security token generated on daemon launch.
  - Scan with Android phone on Wi-Fi or Tailscale to edit notes on mobile.
  - Installable as an Android PWA ("Add to Home screen").
- **🎨 Hybrid CodeMirror 6 Editor**:
  - GitHub Flavored Markdown (GFM) tables & task lists (`- [x]`).
  - Mathematical equations via KaTeX (`$math$`, `$$display$$`).
  - Inline Mermaid diagrams (`mermaid.js`).
  - Obsidian-style Wiki-links (`[[Note Name]]`).
  - Automatic image paste: pastes images directly into an `assets/` subfolder.
- **🌿 Built-in Git Source Control**:
  - Commit, push, pull, and review unstaged/modified files directly from the UI sidebar.

---

## 🚀 Quick Start

### 1. Running the Editor
Point the editor to any local folder or project on your computer:

```bash
# Open current directory
agy-md-editor

# Open a specific folder
agy-md-editor ~/Documents/Notes

# Open in standalone desktop app window mode
agy-md-editor --app ~/Documents/Notes
```

### 2. CLI Options
```text
  -port int
        HTTP server port (default 8080)
  -listen string
        Listen address (default "0.0.0.0" for LAN/mobile access)
  -token string
        Secret access token (auto-generated if empty)
  -app
        Launch browser in standalone desktop app window
  -no-browser
        Do not auto-open browser on launch
```

### 3. Pairing Android / Mobile
When you launch `agy-md-editor`, the terminal prints an ASCII QR code with your local LAN/Tailscale IP and security token:
1. Scan the QR code with your phone camera or QR reader.
2. Open the URL in mobile Chrome or Firefox.
3. Tap the browser menu `⋮` and choose **"Add to Home screen"** to install it as an app.

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+P` / `Cmd+P` | Quick Open file fuzzy finder |
| `Ctrl+Shift+F` | Global Full-Text Search across workspace |
| `Ctrl+S` / `Cmd+S` | Save active file |
| `Ctrl+N` / `Cmd+N` | New Untitled note |
| `Ctrl+W` | Close active tab |

---

## 🛠️ Building from Source

### Prerequisites
- **Node.js** >= 18
- **Go** >= 1.22

### Build Commands
```bash
# Install frontend dependencies and build assets
cd web && npm install && npm run build

# Build Go daemon binary
cd ../server && go build -o ../bin/agy-md-editor main.go

# Or simply using make
make build
make run
```

### Cross-Compiling for Windows and Linux
```bash
make release
```
This generates:
- `bin/agy-md-editor-linux-amd64`
- `bin/agy-md-editor-windows-amd64.exe`

---

## 📄 License
MIT License.
