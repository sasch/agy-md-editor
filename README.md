# AGY Markdown Editor (v0.20.0)

![Vibe Coded with Google Antigravity](https://img.shields.io/badge/Vibe%20Coded%20with-Google%20Antigravity-7c3aed?style=for-the-badge&logo=google&logoColor=white)

> *This application was **vibe coded with Google Antigravity**.*
>
> **Website & Screenshots:** [sasch.github.io/agy-md-editor](https://sasch.github.io/agy-md-editor/)

A fast, lightweight, offline-first desktop Markdown editor designed for speed, distraction-free writing, and seamless pair-programming with AI coding assistants (Google Antigravity, Claude, Aider) on **Linux** and **Windows**.

Powered by **[Wails v2](https://wails.io)** (Go + React + TypeScript + Vite + TipTap), it runs as a pure standalone native desktop application with **zero network ports or web servers**.

---

## ✨ Key Features

- **🚀 100% Offline & Pure Standalone Desktop App**:
  - Native desktop window powered by WebKitGTK (Linux) and WebView2 (Windows).
  - Zero open sockets, zero network ports, zero telemetry.
  - Direct, instant filesystem access.
- **🖥️ Native Desktop Menu Bar**:
  - **File**: New File (<kbd>Ctrl+N</kbd>), Open File... (<kbd>Ctrl+O</kbd>), Quick Open... (<kbd>Ctrl+Shift+P</kbd>), Open Workspace Directory... (<kbd>Ctrl+Shift+O</kbd>), Save (<kbd>Ctrl+S</kbd>), Save As... (<kbd>Ctrl+Shift+S</kbd>), Print / Save as PDF... (<kbd>Ctrl+P</kbd>), Close Tab (<kbd>Ctrl+W</kbd>), Exit (<kbd>Ctrl+Q</kbd>).
  - **Settings**: Direct access to editor preferences modal.
  - **Help**: Searchable in-app How to Use / User Guide, Keyboard Shortcuts (`F1`), About modal, Version History & Changelog, Check for Updates, and GitHub Issue reporter.
- **📂 Workspace File Tree & Multi-Tab Editing**:
  - Open any local repository or notes vault.
  - Multi-tab document management with unsaved indicator (`•`), session persistence across restarts, and middle-click to close.
  - All folders expanded by default, with toolbar controls to **Expand All**, **Collapse All**, and **Sort Files** (Name A–Z / Z–A, Modified Newest / Oldest, always keeping folders A–Z at the top), plus an always-visible live filename filter bar.
  - **Recent Files & Reopen Closed Tab (`Ctrl+Shift+T`)**: Per-workspace Most Recently Used (MRU) list synced with pinned notes in a collapsible Explorer **Recent** section, **File → Open Recent** submenu, and **Quick Open (`Ctrl+Shift+P`)**, automatically updated on rename/move/delete.
  - **Pinned Notes & Bookmark Groups (`Ctrl+Alt+B`)**: Dedicated left **Bookmarks** sidebar stored in workspace `.agy/bookmarks.json` with a collapsible **Pinned** list and flat color-coded **Groups** for workspace files and folders, optional custom labels, drag-and-drop ordering and cross-group moves, **Open All Notes**, Quick Open search over custom labels and group names, and `Missing` badges for externally missing entries.
  - **Reveal in Explorer (`Shift+Alt+E`) & File Manager (`Shift+Alt+R`)**: Available in WYSIWYG, Raw Markdown, Tab bar, and File menus (plus Explorer file right-click for native reveal). Switches to Explorer, expands ancestors, clears hiding filters, flash-highlights the row ready for `F2` rename, and highlights the file in Windows Explorer, Linux file managers (D-Bus `FileManager1.ShowItems` with `xdg-open` fallback), or macOS Finder.
  - Inline creation (**New File** / **New Folder** via folder right-click or header buttons; pre-fills today's generated date prefix for Markdown notes with cursor at the end, strips dangling separators for date-only notes with collision auto-increment, and preserves `.txt` or any custom extension), `F2` inline rename, drag-and-drop moving, and a fuzzy **Move to...** folder picker with automatic bidirectional Markdown link rewriting.
  - **Dated New Notes, Predefined Folder & Template (`Settings → Notes`)**: Both Explorer **New File** and <kbd>Ctrl+N</kbd> / Tab **+** generate date-prefixed notes (syncing with the Calendar Dated Notes format by default) and apply a customizable Markdown template (`{{date}}`, `{{title}}`, `{{time}}`, `{{weekday}}`, `{{year}}`, `{{month}}`, `{{day}}`) with live previews and one-click **Reset to Default**. Configure a per-workspace predefined folder pattern (e.g. `diary/{{year}}/{{year}}-{{month}}` or `[YEAR]/[MONTH]` aliases) so <kbd>Ctrl+N</kbd>, File menu New File, and Tab **+** create notes directly on disk (auto-creating missing subfolders) with configurable **Create Numbered Copy** or **Open Existing Note** collision handling.
- **🖼️ Clipboard Image Pasting**:
  - Paste screenshots or copied images directly into documents with <kbd>Ctrl+V</kbd>.
  - Automatically saves images to workspace `assets/image-YYYYMMDD-HHmmss.png` and renders inline live.
- **📋 Instant Clipboard Copying**:
  - One-click copy options available via Tab context menu, File Tree context menu / hover actions, Menu Bar, and global keyboard shortcuts:
    - **Copy File Name** (<kbd>Ctrl+Alt+N</kbd>)
    - **Copy Full Path** (<kbd>Ctrl+Alt+C</kbd>)
    - **Copy Relative Path** (<kbd>Ctrl+Alt+Shift+C</kbd>)
- **🎨 Modern Dual Editor (WYSIWYG & Raw Source)**:
  - **TipTap WYSIWYG Mode**: Visual formatting with Obsidian/One Dark color hierarchy, lossless blank-line preservation (keeps plain `\n` spacing between blocks, around lists/tasks, after frontmatter, and in Print Preview), collapsible headlines/chapters (remembered per file across restarts), date-safe ordered list handling (`01. Dez 2026` stays plain text), right-click context menu for links & text (Open Link, Copy Link URL/Text, Cut/Copy/Paste, Spellcheck), live GitHub Flavored Markdown (GFM) tables, nested interactive task lists (`- [x]`), Smart Typography (`-->` → `→`, `=>` → `⇒`, dashes, math & symbols), and lossless HTML comment styling (`<!-- gtid:... -->` as subtle badges).
  - **CodeMirror 6 Source Mode**: Clean syntax-highlighted raw markdown editor with native fold gutter, `@` linking, and `Ctrl+V` image paste.
  - **In-File Find & Replace + Search Overview Ruler**: Floating VS Code-style bar (`Ctrl+F` / `Ctrl+H`) in both WYSIWYG and Raw modes with live match highlighting, case-sensitive toggle, and a right-edge vertical overview ruler showing clickable proportional tick marks for every match in the note.
  - **Right-Side Outline Sidebar (`Ctrl+Alt+O`)**: Collapsible, mouse-resizable Obsidian-style heading outline working live in both WYSIWYG and Raw modes with quick keyword filtering, active-heading scroll tracking, and click-to-jump (auto-unfolding collapsed chapters). Left sidebars (Explorer, Search, Git) are also mouse-resizable with persisted widths and double-click to reset.
  - **Note, File & People Linking (`@` / `Ctrl+K`)**: Type `@` in WYSIWYG or Raw mode to open a cursor-anchored autocomplete popover listing **People** first (including one-step **Create person**), **Workspace Notes**, and **Workspace Files** (`.html`, `.pdf`, `.xlsx`, diagrams, etc.), inserting standard relative Markdown links (`[@Name](People/Name.md)` styled as indigo pills with profile hover cards). Press <kbd>Ctrl+K</kbd> anytime for the full Link modal supporting workspace files, pasted local Windows/UNC paths, `file://` URIs, and web URLs. Bare local paths and `file://` links are clickable directly in notes (workspace files stay portable, `.html`/`.htm` open in your default browser, and external web URLs open in your OS default browser).
  - **Frontmatter Visual Card**: Clean YAML frontmatter card rendered only when frontmatter is present (collapsed by default when opening notes), with "+ Properties" button to add on demand.
- **📐 Mermaid & Excalidraw Diagrams (Standalone & Inline)**:
  - Open, view, and edit standalone **Mermaid** (`.mmd`, `.mermaid`) diagrams with Preview / Split / Code modes, scroll-wheel zoom, drag-to-pan, Dark/Light canvas toggle, and Copy SVG / Export SVG & PNG.
  - Open, view, and interactively edit **Excalidraw** (`.excalidraw`) and **Obsidian Excalidraw** (`.excalidraw.md`, supporting both `json` and LZ-String `compressed-json`) files with safe View mode, 1-click Edit unlock, Raw source view, bundled offline fonts, and lossless frontmatter / `# Text Elements` round-tripping.
  - Renders inline ` ```mermaid ` fenced blocks and embedded diagrams (`![](...)` and Obsidian `![[...]]`) live inside Markdown notes with a **fullscreen 600% zoom & pan lightbox** and full **Print / Save as PDF** support.
- **🖨️ Print & Save as PDF (`Ctrl+P`)**:
  - Live in-app Print Preview modal wired to the native OS print dialog on Linux (WebKitGTK) and Windows (WebView2) for crisp vector PDFs and paper output.
  - Configurable light/dark print theme, paper size (A4/Letter), orientation, margins, font scale, optional YAML frontmatter and title/date header, Raw Markdown source printing, folded chapter handling, and `<!-- pagebreak -->` support, with settings persisted across sessions.
- **⚡ Universal Search**:
  - **Quick Open (`Ctrl+Shift+P`)**: High-speed fuzzy search across all files in your workspace.
  - **Global Full-Text Search (`Ctrl+Shift+F`)**: Ripgrep-speed workspace search with live line previews.
- **⚙️ Auto-Save & User Preferences**:
  - Configurable Auto-Save modes: **On Tab Blur** (saves automatically when switching tabs or unfocusing the window) or **Debounced** (timed interval).
  - Live editor font size zoom (`10–32 px` via <kbd>Ctrl</kbd>+<kbd>+</kbd> / <kbd>Ctrl</kbd>+<kbd>-</kbd> / <kbd>Ctrl</kbd>+<kbd>0</kbd> and <kbd>Ctrl</kbd>+Mousewheel across WYSIWYG and CodeMirror, with proportional heading scaling and independent toggles in **Settings → Editor**), line numbers toggle, word wrap toggle, and Git polling interval.
- **🔤 Simultaneous English + German Spellcheck**:
  - Built-in 100% offline dual-language spell checking (EN + DE simultaneously) with red wavy underlines, right-click suggestions, personal dictionary, and language selector in Settings.
- **🪟 Window State & Dynamic Window Title**:
  - Defaults to `950 × 1280` on first launch (clamped automatically on smaller displays) and remembers your last window size, screen position, and maximized state across restarts.
  - Guided first-start Workspace Setup popup (open existing folder, create new folder with starter `Welcome.md`, or clone a Git repo) so fresh launches never open the executable folder.
  - Live window title displaying: `AGY Markdown Editor v0.20.0 — <Active Note> (<Workspace>)`.
- **🔄 In-App GitHub Auto-Updater**:
  - Silently checks GitHub Releases on startup (toggleable in **Settings → General**) or manually via **Help → Check for Updates...**, downloads the latest Linux or Windows binary with a live progress bar, auto-saves dirty tabs, replaces the executable in place, and restarts automatically.
- **📅 iCal Calendar & Meeting Notes (`Ctrl+Alt+K`)**:
  - Dedicated left sidebar panel with a mini month grid (Monday/Sunday week start, 24h/12h clock), Selected Day and Upcoming 7d views, event search, and per-calendar color toggles.
  - Subscribe to multiple remote `.ics` / `webcal://` feeds (Google, Outlook, Nextcloud, Apple iCloud) and local `.ics` files stored globally in local app config (never inside workspace Git repos), with disk caching for instant startup and offline viewing plus configurable background auto-sync.
  - Parses recurring events (`RRULE`, `EXDATE`, `RECURRENCE-ID`), Windows/IANA timezones, and strips HTML and Teams/Zoom/Meet boilerplate footers while extracting join links.
  - One-click **New Note / Open Note** using a customizable target folder, filename pattern, and YAML frontmatter Markdown template in **Settings → Calendar**, plus **Insert into Active Note**, **Copy as Markdown**, **Open Event**, and **Join Meeting**.
  - **Dated Workspace Notes & Tasks in Calendar**: Automatically surfaces date-prefixed Markdown notes (purple **Notes** pill) and workspace tasks with due dates (amber **Tasks** pill, open-task mini-calendar dots, **Overdue** block on Today, checkbox toggling, jump-to-line, and inline due-date rescheduling/clearing) inside the Calendar sidebar — even without iCal feeds configured.
- **👥 People Database, `@` Mentions & Relationship Graph (`Ctrl+Alt+P`)**:
  - Stores people as plain Git-friendly Markdown files with YAML frontmatter (`name`, `role`, `org`, `email`, `aliases`, `tags`) in a per-workspace configurable folder (default `People/`, with an in-app folder picker, native Browse dialog, and live count preview under **Settings → People**), automatically updating links and the folder setting when renamed or moved.
  - Dedicated left **People Sidebar** to browse, filter, and sort people (including an **Open Tasks** filter), inspect per-person backlinks grouped by note & section with click-to-jump, and toggle `- [ ]` action items mentioning them directly from the sidebar.
  - Interactive **People Relationship Graph** mapping co-mentions across notes and profile-to-profile links with drag/pan/zoom, Org/Tag/Person coloring, shared-notes filtering, and clickable edges revealing the exact notes connecting any two people.
- **✅ Tasks Summary Sidebar (`Ctrl+Alt+T`)**:
  - Aggregates all standard Markdown checkboxes (`- [ ]` / `- [x]`) and nested sub-tasks across your workspace with clickable **Open / Overdue / Today / Done** summary counters, live search, in-place checkbox toggling, and click-to-jump to source lines.
  - Parses both Obsidian Tasks emoji and plain-text metadata (`📅 YYYY-MM-DD`, `due:YYYY-MM-DD`, `@due(...)`, `[due:: YYYY-MM-DD]`, `🔺/⏫/🔼/🔽`, `p0–p3`, `!high/!med/!low`, `#tags`, and `@people` links), with an inline due-date picker popover (Today / Tomorrow / Next Week presets, mini-month grid, and Clear) and configurable **Default Due Date Format** under **Settings → Tasks**.
  - Switchable grouping (**Note**, **Due Date**, **Priority**, **Person**, **Folder**, **Flat List**), sorting (**Modified**, **Due Date**, **Priority**, **Note A–Z**, **Text A–Z** with Asc/Desc toggle), collapsible filters, and per-workspace **Excluded Folders** under **Settings → Tasks**.
- **🌿 Built-in Git Source Control & Graph**:
  - Clone and pull public GitHub repositories directly in the open workspace folder (or a `<repo-name>/` subfolder when non-empty) — works out-of-the-box via a built-in pure-Go fallback even without `git` installed or in `PATH`.
  - View, copy, open on GitHub, or edit the active `origin` remote URL directly in the sidebar.
  - Switch between **Changes** (pull, stage, commit, push) and **Graph** (read-only SVG commit tree with branch badges, version tag pills, and click-to-expand commit details & changed files).

---

## ⌨️ Keyboard Shortcuts

Press <kbd>F1</kbd> (or open **Help → Keyboard Shortcuts**) inside the app for the complete, searchable shortcut reference.

| Shortcut | Action |
|---|---|
| <kbd>Ctrl</kbd> + <kbd>N</kbd> | New File |
| <kbd>Ctrl</kbd> + <kbd>O</kbd> | Open File (Native Dialog) |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>O</kbd> | Open Workspace Directory |
| <kbd>Ctrl</kbd> + <kbd>S</kbd> | Save Active File |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd> | Save File As... |
| <kbd>Ctrl</kbd> + <kbd>W</kbd> | Close Active Tab |
| <kbd>Ctrl</kbd> + <kbd>P</kbd> | Print / Save as PDF (Preview Modal) |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd> | Quick Open (Fuzzy Finder) |
| <kbd>Ctrl</kbd> + <kbd>F</kbd> / <kbd>Ctrl</kbd> + <kbd>H</kbd> | Find / Find & Replace in Active File |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> | Full-Text Workspace Search |
| `@` | Inline People, Workspace Note, and Workspace File Autocomplete |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> | Insert Note, Local File, or Web Link Modal |
| <kbd>Ctrl</kbd> + <kbd>+</kbd> / <kbd>-</kbd> | Increase / Decrease Editor Font Size (also <kbd>Ctrl</kbd> + Mousewheel) |
| <kbd>Ctrl</kbd> + <kbd>0</kbd> | Reset Editor Font Size to 14 px |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>7</kbd> / <kbd>8</kbd> / <kbd>9</kbd> | Switch between Numbered, Bullet, and Checklist (WYSIWYG & Raw) |
| <kbd>Ctrl</kbd> + <kbd>B</kbd> / <kbd>I</kbd> / <kbd>U</kbd> / <kbd>E</kbd> | Bold / Italic / Underline / Inline Code (WYSIWYG) |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>X</kbd> / <kbd>B</kbd> / <kbd>E</kbd> | Strikethrough / Blockquote / Code Block (WYSIWYG) |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>0</kbd> .. <kbd>6</kbd> | Normal Paragraph / Headings H1–H6 (WYSIWYG) |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>N</kbd> | Copy File Name to Clipboard |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>C</kbd> | Copy Full Absolute Path to Clipboard |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>C</kbd> | Copy Relative Path to Clipboard |
| <kbd>Shift</kbd> + <kbd>Alt</kbd> + <kbd>E</kbd> | Reveal Active File in Explorer |
| <kbd>Shift</kbd> + <kbd>Alt</kbd> + <kbd>R</kbd> | Reveal Active File in Native File Manager |
| <kbd>Shift</kbd> + <kbd>Alt</kbd> + <kbd>P</kbd> | Pin / Unpin Active Note |
| <kbd>Shift</kbd> + <kbd>Alt</kbd> + <kbd>B</kbd> | Bookmark Active Note to Group... |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>O</kbd> | Toggle Outline Sidebar |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>B</kbd> | Toggle Bookmarks & Pinned Sidebar |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>K</kbd> | Toggle iCal Calendar Sidebar |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>P</kbd> | Toggle People & Mentions Sidebar |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>T</kbd> | Toggle Tasks Summary Sidebar |
| <kbd>Ctrl</kbd> + <kbd>,</kbd> | Open Settings |
| <kbd>F1</kbd> | Open Searchable Keyboard Shortcuts Reference |
| <kbd>F2</kbd> | Inline Rename Focused File or Folder (Explorer) |
| <kbd>Ctrl</kbd> + <kbd>Q</kbd> | Quit Application |

---

## 📥 Installation & Download

Pre-compiled standalone binaries for **Linux** (x86_64) and **Windows** (x86_64) are available on the [GitHub Releases page](https://github.com/sasch/agy-md-editor/releases).

### Linux (Arch, Ubuntu, Debian, Fedora, etc.)
1. Download `agy-md-editor` from the latest release.
2. Make it executable:
   ```bash
   chmod +x agy-md-editor
   ```
3. (Optional) Move to your local path:
   ```bash
   mv agy-md-editor ~/.local/bin/
   ```
4. Run:
   ```bash
   agy-md-editor
   ```

*Requires `webkit2gtk-4.1` (or `webkit2gtk-4.0`) installed on your Linux distribution.*

### Windows (10 / 11)
1. Download `agy-md-editor.exe` from the latest release.
2. Double-click to run. (Requires Microsoft Edge WebView2, included by default on Windows 10 and 11).

#### Blocked on first launch (Windows / Corporate PCs)
When you download an `.exe` file through a browser, Windows attaches a hidden "Mark of the Web" tag to flag it as an internet download. Because `agy-md-editor.exe` is not digitally code-signed yet, Windows SmartScreen or corporate security policies may block it from starting and make it look like administrator rights are required.

You do not need admin rights. Clear the download tag once:

1. Right-click `agy-md-editor.exe` and open **Properties**.
2. At the bottom of the **General** tab, check **Unblock** next to the security notice.
3. Click **Apply** and **OK**, then launch the app normally.

Or run the equivalent command in PowerShell from the folder containing the file:

```powershell
Unblock-File .\agy-md-editor.exe
```

This step is only needed when you download the `.exe` manually through a browser. Updates installed via the built-in updater do not receive the browser download tag.

---

## 🛠️ Building from Source

### Prerequisites
- **Go** >= 1.26
- **Node.js** >= 20 & npm
- **Wails CLI v2**:
  ```bash
  go install github.com/wailsapp/wails/v2/cmd/wails@latest
  ```
- **Linux Dependencies** (Ubuntu/Debian: `libgtk-3-dev libwebkit2gtk-4.1-dev`; Arch: `gtk3 webkit2gtk-4.1`)

### Build Commands

```bash
# Clone repository
git clone git@github.com:sasch/agy-md-editor.git
cd agy-md-editor

# Install frontend dependencies
cd frontend && npm install && cd ..

# Live Development Mode (Hot-reload)
wails dev

# Build native Linux binary
make build-linux
# -> Output in build/bin/agy-md-editor

# Cross-compile Windows executable (requires mingw-w64 on Linux)
make build-windows
# -> Output in build/bin/agy-md-editor.exe
```

---

## 📄 License

MIT License. See [LICENSE](LICENSE) for details.
