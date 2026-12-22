export type GuideSectionId =
  | 'getting-started'
  | 'writing-markdown'
  | 'links-images-outline'
  | 'people'
  | 'tasks'
  | 'diagrams'
  | 'explorer-search'
  | 'calendar'
  | 'git-sync'
  | 'print-settings';

export type GuideQuickActionId = 'workspace' | 'shortcuts' | 'settings';

export interface GuideItem {
  id: string;
  title: string;
  summary: string;
  steps?: string[];
  shortcuts?: Array<{ keys: string[]; label: string }>;
  example?: {
    label: string;
    code: string;
  };
  tip?: string;
  keywords?: string[];
}

export interface GuideSection {
  id: GuideSectionId;
  title: string;
  shortTitle: string;
  subtitle: string;
  quickAction?: {
    id: GuideQuickActionId;
    label: string;
  };
  items: GuideItem[];
}

export const USER_GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'getting-started',
    title: 'Getting Started & Workspaces',
    shortTitle: 'Getting Started',
    subtitle: 'Workspaces, tabs, auto-save, and window behavior.',
    quickAction: {
      id: 'workspace',
      label: 'Open / Switch Workspace',
    },
    items: [
      {
        id: 'first-workspace',
        title: 'Choose or create your workspace',
        summary:
          'A workspace is a local folder on disk where your Markdown notes, diagrams, and images live. On first launch, AGY opens the setup popup so you can pick an existing folder, create a new one (with an optional Welcome.md note), or clone a Git repository.',
        steps: [
          'Click the workspace button in the top bar or press Ctrl+Shift+O anytime to switch folders.',
          'You can also pass a folder or file path on the command line when launching the app.',
          'If you skip setup, you can still open and edit standalone files via File -> Open File... (Ctrl+O).',
        ],
        shortcuts: [
          { keys: ['Ctrl', 'Shift', 'O'], label: 'Switch Workspace' },
          { keys: ['Ctrl', 'O'], label: 'Open Standalone File' },
        ],
        keywords: ['setup', 'folder', 'vault', 'first start', 'onboarding', 'cli'],
      },
      {
        id: 'tabs-and-autosave',
        title: 'Multi-tab editing and Auto-Save',
        summary:
          'Open multiple notes side by side in tabs. Unsaved changes show a dot indicator, and your open tabs are restored per workspace the next time you launch.',
        steps: [
          'Middle-click any tab or press Ctrl+W to close it; press Ctrl+Shift+T to reopen the last closed tab.',
          'Toggle Auto-Save directly from the top bar. By default, files save automatically when you switch tabs or leave the window (On Tab Blur).',
          'Press Ctrl+S anytime to save immediately, or Ctrl+Shift+S to save a copy elsewhere.',
        ],
        shortcuts: [
          { keys: ['Ctrl', 'N'], label: 'New Note' },
          { keys: ['Ctrl', 'S'], label: 'Save' },
          { keys: ['Ctrl', 'W'], label: 'Close Tab' },
          { keys: ['Ctrl', 'Shift', 'T'], label: 'Reopen Closed Tab' },
        ],
        keywords: ['tabs', 'autosave', 'save', 'restore', 'session'],
      },
      {
        id: 'window-memory',
        title: 'Window size and position memory',
        summary:
          'On a fresh install the window opens at 950 x 1280 (clamped automatically if your monitor is smaller). When you close AGY, it remembers your last size, screen position, and maximized state for the next launch.',
        tip: 'Drag the borders of the left sidebar or right Outline sidebar to resize them; double-click the resize handle to reset to default width.',
        keywords: ['window', 'resize', 'position', 'startup', 'sidebar', 'layout'],
      },
    ],
  },
  {
    id: 'writing-markdown',
    title: 'Writing & Markdown',
    shortTitle: 'Writing & MD',
    subtitle: 'WYSIWYG and Raw source modes, formatting, tables, frontmatter, and folding.',
    items: [
      {
        id: 'dual-editor-modes',
        title: 'Switch between WYSIWYG and Raw Markdown',
        summary:
          'Use the toolbar toggle to switch seamlessly between rich visual editing (TipTap WYSIWYG) and syntax-highlighted Raw Markdown (CodeMirror 6). Scroll position and cursor context stay in sync.',
        tip: 'Blank lines between paragraphs, lists, and frontmatter are preserved losslessly across WYSIWYG, Raw mode, and disk saves.',
        keywords: ['wysiwyg', 'raw', 'source', 'codemirror', 'tiptap', 'mode'],
      },
      {
        id: 'formatting-lists-tables',
        title: 'Formatting, checklists, and GFM tables',
        summary:
          'Format text using standard Markdown syntax, the editor toolbar, or keyboard shortcuts. Interactive checklists and GitHub Flavored Markdown tables work live in WYSIWYG mode.',
        shortcuts: [
          { keys: ['Ctrl', 'B'], label: 'Bold' },
          { keys: ['Ctrl', 'I'], label: 'Italic' },
          { keys: ['Ctrl', 'E'], label: 'Inline Code' },
          { keys: ['Ctrl', 'Alt', '1'], label: 'Heading 1 (0–6)' },
          { keys: ['Ctrl', 'Shift', '7'], label: 'Numbered List' },
          { keys: ['Ctrl', 'Shift', '8'], label: 'Bullet List' },
          { keys: ['Ctrl', 'Shift', '9'], label: 'Checklist' },
        ],
        example: {
          label: 'Nested checklist & Smart Typography',
          code: '- [x] Draft outline --> ready for review\n  - [ ] Add architecture diagram\n- Pricing: 10 != 20 => check totals',
        },
        keywords: ['bold', 'italic', 'headings', 'tables', 'checklist', 'tasks', 'typography', 'arrows'],
      },
      {
        id: 'frontmatter-folding-comments',
        title: 'YAML frontmatter, collapsible headings, and HTML comments',
        summary:
          'Notes with YAML frontmatter display a collapsible Properties card at the top of the document. Click "+ Properties" in the toolbar to add frontmatter to any note.',
        steps: [
          'Click the chevron next to any heading in WYSIWYG mode (or the fold gutter in Raw mode) to collapse a section. Folded chapters are remembered per file.',
          'Inline HTML comments like <!-- note: draft --> render as subtle badges in WYSIWYG mode without altering the underlying file.',
        ],
        keywords: ['yaml', 'frontmatter', 'properties', 'fold', 'collapse', 'html', 'comments'],
      },
    ],
  },
  {
    id: 'links-images-outline',
    title: 'Links, Images & Outline',
    shortTitle: 'Links & Outline',
    subtitle: 'Note linking, screenshot pasting, document outline, and in-file search.',
    items: [
      {
        id: 'note-linking',
        title: 'Mention people or link notes with @ and Ctrl+K',
        summary:
          'Type @ anywhere in WYSIWYG or Raw mode to open an inline cursor-anchored picker showing People first and Workspace Notes below. Press Ctrl+K anytime for the full Link modal with custom labels and web URLs.',
        steps: [
          'Keep typing after @ (for example @alice) to fuzzy-filter people by name, alias, role, organization, or tag, as well as workspace notes.',
          'Press Enter or Tab to insert the relative Markdown link, or Escape to keep @ as plain text.',
          'Hover any internal link, person pill, or web URL to preview details in a floating tooltip.',
          'Right-click a link to open it, inspect a person in the People sidebar, or copy its URL or display text.',
        ],
        shortcuts: [
          { keys: ['@'], label: 'Inline People & Note Picker' },
          { keys: ['Ctrl', 'K'], label: 'Insert Note or Web Link' },
        ],
        keywords: ['link', 'wikilink', 'autocomplete', '@', 'mention', 'people', 'tooltip', 'url'],
      },
      {
        id: 'paste-images',
        title: 'Paste screenshots directly into notes',
        summary:
          'Copy any image or screenshot to your clipboard and press Ctrl+V inside a note. AGY automatically saves the PNG into your workspace assets/ folder with a timestamped filename and inserts the Markdown image link.',
        shortcuts: [{ keys: ['Ctrl', 'V'], label: 'Paste Image to assets/' }],
        example: {
          label: 'Generated Markdown image link',
          code: '![image](assets/image-20261216-093000.png)',
        },
        keywords: ['image', 'screenshot', 'clipboard', 'paste', 'assets', 'png'],
      },
      {
        id: 'outline-and-find',
        title: 'Outline sidebar and in-file Find & Replace',
        summary:
          'Keep long documents easy to navigate with the live Outline sidebar on the right and the VS Code-style Find & Replace bar.',
        steps: [
          'Press Ctrl+Alt+O (or click Outline in the top bar) to toggle the heading outline, filter headings by keyword, and jump to any section (auto-unfolding collapsed chapters).',
          'Press Ctrl+F to find or Ctrl+H to find and replace in both WYSIWYG and Raw modes. Click ticks on the right-edge overview ruler to jump directly to matches.',
        ],
        shortcuts: [
          { keys: ['Ctrl', 'Alt', 'O'], label: 'Toggle Outline' },
          { keys: ['Ctrl', 'F'], label: 'Find in File' },
          { keys: ['Ctrl', 'H'], label: 'Find & Replace' },
        ],
        keywords: ['outline', 'toc', 'headings', 'find', 'replace', 'ruler', 'search'],
      },
    ],
  },
  {
    id: 'people',
    title: 'People, @ Mentions & Relationship Graph',
    shortTitle: 'People & @',
    subtitle: 'Markdown-backed people database, inline @ autocomplete, action items, and connections.',
    quickAction: {
      id: 'settings',
      label: 'People Settings',
    },
    items: [
      {
        id: 'people-database',
        title: 'Store people as plain Markdown profiles',
        summary:
          'Each person lives as a regular Markdown file in your People folder (configurable per workspace with a global default under Settings -> People) with YAML frontmatter for name, role, organization, email, aliases, and tags. Because profiles are standard notes, they work offline, sync cleanly via Git, and stay compatible with Obsidian.',
        steps: [
          'Open the People sidebar via the Users icon in the left bar or press Ctrl+Alt+P.',
          'Click the Settings gear icon or the folder badge in the People sidebar to pick an existing folder in your workspace, browse via the native folder dialog, or set a custom folder path for that workspace.',
          'Click + to add a person with full details, or create profiles manually inside your People folder.',
          'Rename or move a person file (or the People folder itself) anytime in Explorer (F2): AGY rewrites all incoming [@Name](...) links and automatically updates the workspace People folder setting.',
        ],
        shortcuts: [{ keys: ['Ctrl', 'Alt', 'P'], label: 'Toggle People Sidebar' }],
        example: {
          label: 'People/Alice Smith.md',
          code: '---\ntype: person\nname: "Alice Smith"\nrole: "Engineering Lead"\norg: "Acme Corp"\nemail: "alice@acme.com"\naliases: ["Alice", "AS"]\ntags: ["engineering", "backend"]\n---\n\n# Alice Smith',
        },
        keywords: ['people', 'contacts', 'database', 'frontmatter', 'yaml', 'profile', 'folder'],
      },
      {
        id: 'people-at-mentions',
        title: 'Insert and quick-create people inline with @',
        summary:
          'Type @ in WYSIWYG or Raw mode to open a live autocomplete popup right at your cursor. People appear first (matched by name, aliases, role, org, or tags), followed by workspace notes.',
        steps: [
          'Select a person to insert a standard relative link such as [@Alice Smith](People/Alice%20Smith.md), styled as an indigo pill in WYSIWYG mode.',
          'If the person does not exist yet, choose Create person "..." at the bottom of the popup to create their profile file and insert the link in one step.',
          'Hover a pill for a quick profile card with role, org, mention count, and open tasks. Click a pill to inspect the person in the sidebar, or Ctrl+Click to open their note (customizable in Settings -> People).',
        ],
        shortcuts: [{ keys: ['@'], label: 'Mention Person or Link Note' }],
        tip: 'Typing an email address like alice@acme.com never triggers the mention popup.',
        keywords: ['@', 'mention', 'autocomplete', 'pill', 'quick create', 'inline'],
      },
      {
        id: 'people-tasks-backlinks',
        title: 'Track who is doing what across all notes',
        summary:
          'Open any person in the People sidebar to inspect every Markdown task (- [ ]) and note mention referencing them across your entire workspace.',
        steps: [
          'Use the Tasks tab to see open and completed action items mentioning that person. Check or uncheck tasks directly from the sidebar to update the note on disk.',
          'Use the Mentions tab to browse backlinks grouped by note with section headings and line numbers, and click any row to jump directly to that line.',
          'Use the Open Tasks filter pill in the People directory to focus immediately on people with pending action items.',
        ],
        example: {
          label: 'Action item tracked automatically',
          code: '- [ ] [@Alice Smith](People/Alice%20Smith.md) review API schema before Friday',
        },
        keywords: ['tasks', 'todo', 'action items', 'backlinks', 'mentions', 'who is doing what'],
      },
      {
        id: 'people-relationship-graph',
        title: 'Explore how people connect with the Relationship Graph',
        summary:
          'Whenever two people are mentioned in the same note (or one person profile links to another), AGY links them together in the Connections tab and the interactive Relationship Graph.',
        steps: [
          'Click the Network icon in the People sidebar header (or Open in Relationship Graph inside any person inspector) to launch the interactive canvas.',
          'Drag nodes to arrange them, drag the canvas to pan, and scroll to zoom. Filter by minimum shared notes, hide unconnected people, or color nodes by Org, Tag, or Person.',
          'Click any node to inspect their summary and neighbors, or click any connecting edge to see and open the exact notes combining those two people.',
        ],
        keywords: ['graph', 'network', 'relationships', 'co-mentions', 'connections', 'shared notes'],
      },
    ],
  },
  {
    id: 'tasks',
    title: 'Tasks Summary Sidebar',
    shortTitle: 'Tasks',
    subtitle: 'Workspace-wide task aggregation, due dates, priorities, grouping, filtering, and search.',
    quickAction: {
      id: 'settings',
      label: 'Configure Excluded Folders',
    },
    items: [
      {
        id: 'tasks-overview',
        title: 'Aggregate all Markdown checkboxes across your workspace',
        summary:
          'Press Ctrl+Alt+T or click the CheckSquare icon in the left Activity Bar to open the Tasks sidebar. Every standard Markdown task (- [ ] / - [x]), including nested sub-tasks, is indexed live across your workspace.',
        steps: [
          'Use the clickable summary strip at the top to jump straight to Open, Overdue, Today, or Done tasks.',
          'Check or uncheck any task directly from the sidebar to flip [ ] <-> [x] on disk while keeping open editor tabs synced.',
          'Click any task text to open its source note and jump directly to that line.',
        ],
        shortcuts: [{ keys: ['Ctrl', 'Alt', 'T'], label: 'Toggle Tasks Sidebar' }],
        keywords: ['tasks', 'todo', 'checkbox', 'summary', 'sidebar', 'subtasks'],
      },
      {
        id: 'tasks-metadata-syntax',
        title: 'Due dates, priorities, #tags, and @people',
        summary:
          'Tasks automatically extract optional inline metadata in both Obsidian Tasks emoji syntax and plain text without modifying your Markdown.',
        example: {
          label: 'Supported inline task metadata',
          code: '- [ ] Send roadmap to [@Alice Smith](People/Alice%20Smith.md) 📅 2026-12-20 ⏫ #q4\n  - [ ] Confirm budget numbers due:2026-12-18 p2 #finance',
        },
        tip: 'Click any #tag or priority badge on a task to filter by it. Click an @person chip to filter, or Ctrl+Click to jump to their People profile.',
        keywords: ['due date', 'priority', 'emoji', 'obsidian tasks', 'tags', 'mentions', 'p1', 'p2', 'p3'],
      },
      {
        id: 'tasks-filter-group-sort',
        title: 'Group, sort, filter, and exclude folders',
        summary:
          'Group tasks by Note, Due Date, Priority, Person, Folder, or Flat List; sort by Modified, Due Date, Priority, Note, or Task Text (Asc/Desc); and combine search with Current Note, Due, Priority, Person, Tag, and Folder filters.',
        steps: [
          'Click the gear icon in the Tasks sidebar header (or Settings -> Tasks) to exclude folders like Templates or Archive per workspace.',
        ],
        keywords: ['group', 'sort', 'filter', 'search', 'exclude', 'templates', 'archive'],
      },
    ],
  },
  {
    id: 'diagrams',
    title: 'Mermaid & Excalidraw Diagrams',
    shortTitle: 'Diagrams',
    subtitle: 'Standalone diagram editors, inline blocks, lightbox zoom, and exports.',
    items: [
      {
        id: 'mermaid-diagrams',
        title: 'Mermaid diagrams (.mmd, .mermaid, and inline blocks)',
        summary:
          'Write fenced ```mermaid blocks directly inside Markdown notes, or create standalone .mmd files from File -> New Mermaid Diagram.',
        steps: [
          'Standalone Mermaid files offer Preview, Split, and Code views with scroll-wheel zoom, drag-to-pan, and a Dark/Light canvas toggle.',
          'Export rendered diagrams as SVG or PNG, or copy SVG/PNG directly to the clipboard.',
        ],
        example: {
          label: 'Inline Mermaid fenced block',
          code: '```mermaid\nflowchart LR\n  A[Idea] --> B[Markdown Note]\n  B --> C[PDF Export]\n```',
        },
        keywords: ['mermaid', 'flowchart', 'sequence', 'mmd', 'svg', 'png', 'export'],
      },
      {
        id: 'excalidraw-drawings',
        title: 'Excalidraw and Obsidian Excalidraw drawings',
        summary:
          'Create standalone .excalidraw drawings via File -> New Excalidraw Drawing, or open existing Obsidian .excalidraw.md files (both plain JSON and compressed-json formats are supported).',
        steps: [
          'Drawings open in safe View mode by default so scrolling never accidentally moves shapes. Click Edit to unlock the interactive canvas.',
          'Fonts are bundled offline, and Obsidian frontmatter and # Text Elements are preserved on save.',
        ],
        keywords: ['excalidraw', 'obsidian', 'drawing', 'whiteboard', 'sketch', 'canvas'],
      },
      {
        id: 'embed-and-lightbox',
        title: 'Embed diagrams in notes and zoom in fullscreen',
        summary:
          'Embed standalone diagram files in any Markdown note using standard Markdown ![](diagrams/arch.mmd) or Obsidian ![[arch.excalidraw]] syntax. Click any inline or embedded diagram to open the fullscreen lightbox with up to 600% zoom and pan.',
        example: {
          label: 'Embedding diagram files',
          code: '![](diagrams/architecture.mmd)\n![[sketch.excalidraw]]',
        },
        keywords: ['embed', 'lightbox', 'zoom', 'pan', 'obsidian'],
      },
    ],
  },
  {
    id: 'explorer-search',
    title: 'Explorer, Recent Files & Search',
    shortTitle: 'Explorer & Search',
    subtitle: 'Organizing files, moving with link updates, quick open, and full-text search.',
    items: [
      {
        id: 'explorer-management',
        title: 'Create, sort, rename, and move files safely',
        summary:
          'Use the File Explorer on the left to manage your entire workspace without leaving the editor.',
        steps: [
          'Use the Explorer header buttons (or right-click any folder) to create files or folders. Extensionless filenames automatically default to .md.',
          'Filter files live using the filter box at the top of the Explorer, or switch sorting between Name (A–Z / Z–A) and Modified time.',
          'Press F2 to rename a focused item, or drag and drop / right-click -> Move to... to move files. Incoming and outgoing Markdown links across the workspace update automatically.',
        ],
        shortcuts: [{ keys: ['F2'], label: 'Rename in Explorer' }],
        keywords: ['explorer', 'tree', 'rename', 'move', 'drag', 'drop', 'sort', 'filter', 'links'],
      },
      {
        id: 'recent-and-quick-open',
        title: 'Recent files, Quick Open, and Global Search',
        summary:
          'Jump to any note in milliseconds using Quick Open or search across every text file in the workspace.',
        steps: [
          'Pin favorite files in the collapsible Recent section of the Explorer, or access recent notes under File -> Open Recent.',
          'Press Ctrl+Shift+P for fuzzy Quick Open across filenames and recent files.',
          'Press Ctrl+Shift+F to search file contents across the entire workspace and click any matching line to jump straight to it.',
        ],
        shortcuts: [
          { keys: ['Ctrl', 'Shift', 'P'], label: 'Quick Open' },
          { keys: ['Ctrl', 'Shift', 'F'], label: 'Global Search' },
        ],
        keywords: ['recent', 'pin', 'quick open', 'fuzzy', 'global search', 'grep'],
      },
      {
        id: 'copy-paths',
        title: 'Copy file names and paths for AI assistants or scripts',
        summary:
          'Quickly copy the active file name, workspace-relative path, or full filesystem path from the File menu, tab/explorer context menus, or global shortcuts.',
        shortcuts: [
          { keys: ['Ctrl', 'Alt', 'N'], label: 'Copy File Name' },
          { keys: ['Ctrl', 'Alt', 'Shift', 'C'], label: 'Copy Relative Path' },
          { keys: ['Ctrl', 'Alt', 'C'], label: 'Copy Full Path' },
        ],
        keywords: ['copy', 'path', 'clipboard', 'filename', 'relative', 'absolute'],
      },
    ],
  },
  {
    id: 'git-sync',
    title: 'Git Source Control',
    shortTitle: 'Git & Sync',
    subtitle: 'Cloning, committing, pushing, pulling, and inspecting history.',
    items: [
      {
        id: 'git-changes',
        title: 'Commit, pull, and push from the Git sidebar',
        summary:
          'Click the branch icon in the left bar to open Source Control. An orange badge indicates uncommitted changes in your workspace repository.',
        steps: [
          'Review modified, staged, and untracked files in the Changes tab.',
          'Enter a commit message and click Commit, then Pull or Push to sync with your remote.',
          'View, copy, open in your browser, or edit the origin remote URL directly from the sidebar header.',
        ],
        keywords: ['git', 'commit', 'push', 'pull', 'remote', 'origin', 'sync'],
      },
      {
        id: 'git-clone-and-fallback',
        title: 'Clone repositories with zero external setup',
        summary:
          'Clone any Git repository from the first-start setup popup or from the Git sidebar when viewing a non-Git folder. AGY uses your system git CLI when available and automatically falls back to a built-in pure-Go Git engine if git is not installed.',
        keywords: ['clone', 'github', 'go-git', 'fallback', 'https', 'ssh'],
      },
      {
        id: 'git-graph',
        title: 'Inspect history in the Commit Graph',
        summary:
          'Switch to the Graph tab inside the Git sidebar to browse a visual commit tree with branch labels and version tags. Click any commit to inspect its full message and list of changed files.',
        keywords: ['graph', 'history', 'commits', 'branches', 'tags', 'diff'],
      },
    ],
  },
  {
    id: 'print-settings',
    title: 'Printing, Spellcheck & Settings',
    shortTitle: 'Print & Settings',
    subtitle: 'PDF export, offline dual-language spellcheck, preferences, and updates.',
    quickAction: {
      id: 'settings',
      label: 'Open Settings',
    },
    items: [
      {
        id: 'print-pdf',
        title: 'Print and Save as PDF',
        summary:
          'Press Ctrl+P (or File -> Print / Save as PDF...) to open the live Print Preview modal wired to your OS print dialog for crisp vector PDFs.',
        steps: [
          'Choose Light or Dark print theme, A4 or Letter paper, Portrait or Landscape orientation, margins, and font scale.',
          'Optionally include YAML frontmatter, document title/date header, folded chapters, or print Raw Markdown source.',
          'Insert <!-- pagebreak --> anywhere in a note to force a manual page break in printed/PDF output.',
        ],
        shortcuts: [{ keys: ['Ctrl', 'P'], label: 'Print / Save as PDF' }],
        example: {
          label: 'Manual page break',
          code: 'End of chapter 1.\n\n<!-- pagebreak -->\n\n## Chapter 2',
        },
        keywords: ['print', 'pdf', 'export', 'pagebreak', 'a4', 'letter', 'margins'],
      },
      {
        id: 'offline-spellcheck',
        title: 'Offline English + German spellcheck',
        summary:
          'AGY checks English and German spelling simultaneously 100% offline. Misspelled words are underlined in red; right-click any highlighted word for suggestions or to add it to your personal dictionary.',
        tip: 'Switch between Both (EN + DE), English only, German only, or Off under Settings -> Editor.',
        keywords: ['spellcheck', 'spelling', 'english', 'german', 'dictionary', 'offline'],
      },
      {
        id: 'settings-and-updates',
        title: 'Preferences, font size zoom, and updates',
        summary:
          'Open Settings (Ctrl+,) to configure Auto-Save trigger mode (On Tab Blur vs Debounced), editor font size (10–32 px), zoom toggles, line numbers, word wrap, Default Workspace override, and startup update checks.',
        steps: [
          'Resize Markdown and code editor text live with Ctrl++, Ctrl+-, or Ctrl+Mousewheel, and press Ctrl+0 to reset to 14 px.',
          'You can toggle Ctrl+Mousewheel zoom and Ctrl+/-/0 shortcuts independently under Settings -> Editor.',
          'Use Help -> Check for Updates... anytime to check GitHub Releases and install a newer version in place (dirty tabs are auto-saved before restarting).',
          'Press F1 anytime to open the full searchable Keyboard Shortcuts reference.',
        ],
        shortcuts: [
          { keys: ['Ctrl', ','], label: 'Open Settings' },
          { keys: ['Ctrl', '+ / -'], label: 'Resize Editor Font' },
          { keys: ['Ctrl', '0'], label: 'Reset Font Size' },
          { keys: ['F1'], label: 'Keyboard Shortcuts' },
        ],
        keywords: ['settings', 'preferences', 'update', 'release', 'default workspace', 'font', 'zoom', 'wheel'],
      },
    ],
  },
  {
    id: 'calendar',
    title: 'iCal Calendar & Meeting Notes',
    shortTitle: 'Calendar',
    subtitle: 'Connect .ics feeds and turn events into structured notes in one click.',
    quickAction: {
      id: 'settings',
      label: 'Open Calendar Settings',
    },
    items: [
      {
        id: 'calendar-sources',
        title: 'Connect remote .ics feeds or local .ics files',
        summary:
          'Open the Calendar panel from the left activity bar (or press Ctrl+Alt+K) and open Settings -> Calendar to add remote .ics / webcal:// links (Google Calendar, Outlook, Nextcloud, Apple iCloud) or local .ics files.',
        steps: [
          'Give each calendar a custom name and color tag, and click Test Feed to verify connectivity.',
          'Calendar URLs are stored globally in your local app config directory (outside your workspace Git repository) so secret links are never committed.',
          'Feeds are cached on disk for instant startup and offline browsing, and auto-sync in the background on a configurable interval.',
        ],
        shortcuts: [{ keys: ['Ctrl', 'Alt', 'K'], label: 'Toggle Calendar Sidebar' }],
        keywords: ['calendar', 'ical', 'ics', 'webcal', 'google', 'outlook', 'nextcloud', 'sync', 'cache'],
      },
      {
        id: 'calendar-note-actions',
        title: 'Create notes, insert details, or join meetings',
        summary:
          'Browse events with the mini month grid (Selected Day or Upcoming 7d) or search across dates. Click any event to expand its cleaned details and act on it.',
        steps: [
          'Click New Note (or Open Note if it already exists) to create a Markdown note in your configured target folder using your filename pattern and template.',
          'Click Insert to drop a compact, frontmatter-free Markdown summary at the cursor in the active note, or Copy to put it on your clipboard.',
          'Click Join Meeting to open auto-detected Zoom, Microsoft Teams, Google Meet, or Webex links in your browser.',
        ],
        tip: 'Customize the default folder, filename pattern (e.g. {{date}} - {{title}}.md), and Markdown note template under Settings -> Calendar.',
        keywords: ['meeting', 'note', 'template', 'frontmatter', 'insert', 'zoom', 'teams', 'meet'],
      },
    ],
  },
];
