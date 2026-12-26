import React, { useEffect } from 'react';
import { X, History, Sparkles, CheckCircle2 } from 'lucide-react';

interface VersionHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const VersionHistoryModal: React.FC<VersionHistoryModalProps> = ({ isOpen, onClose }) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in duration-100"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-zinc-900 border border-zinc-700 w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-zinc-950/60">
          <div className="flex items-center gap-2.5 text-zinc-100 font-semibold text-sm">
            <History className="w-4 h-4 text-purple-400" />
            <span>Version History & Release Notes</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Changelog Timeline */}
        <div className="flex-1 p-6 overflow-y-auto space-y-6 text-xs text-zinc-300">
          {/* v0.20.0 */}
          <div className="relative pl-6 border-l-2 border-purple-500/50 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-purple-600 flex items-center justify-center ring-4 ring-zinc-900">
              <Sparkles className="w-2.5 h-2.5 text-white" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.20.0</h3>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-mono font-medium">
                Current Release
              </span>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Pinned Notes &amp; Bookmark Groups (Ctrl+Alt+B, Shift+Alt+P, Shift+Alt+B):</strong> New Bookmarks sidebar stored atomically in workspace <code>.agy/bookmarks.json</code> with a collapsible Pinned list and flat color-coded Bookmark Groups for files and folders, optional custom labels, multi-group membership, drag-and-drop ordering and cross-group moves, <strong>Open All Notes</strong>, Explorer/Tab/Editor/Header/File menu entry points, Quick Open integration (search by label or group name), one-time migration of legacy Recent pins, and automatic rename/delete sync with <code>Missing</code> badges for externally missing entries.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Predefined New-Note Folder (Settings &rarr; Notes):</strong> Per-workspace dynamic folder pattern supporting <code>{'{{year}}'}</code>, <code>{'{{month}}'}</code>, <code>{'{{day}}'}</code>, <code>{'{{date}}'}</code>, and <code>{'{{weekday}}'}</code> plus <code>[YEAR]</code>, <code>[MONTH]</code>, and <code>[DAY]</code> aliases (e.g. <code>diary/{'{{year}}'}/{'{{year}}'}-{'{{month}}'}</code>), folder picker and native Browse dialog, example presets, validation, and live path preview. <strong>Ctrl+N</strong>, File menu New File, and Tab <strong>+</strong> create notes directly on disk (auto-creating missing subfolders) with configurable collision handling (<strong>Create Numbered Copy</strong> vs <strong>Open Existing Note</strong>) and automatic folder-rename sync.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Reveal in Explorer &amp; Native File Manager (Shift+Alt+E, Shift+Alt+R):</strong> Right-click and File menu actions across WYSIWYG, Raw Markdown, Tab bar, and Explorer files. <strong>Reveal in Explorer</strong> switches to Explorer, expands collapsed ancestors, clears hiding filters, scrolls and flash-highlights the row, and focuses Explorer ready for <strong>F2</strong> rename. <strong>Reveal in File Manager</strong> highlights the file in Windows Explorer (<code>/select</code>), Linux file managers (D-Bus <code>FileManager1.ShowItems</code> with <code>xdg-open</code> fallback), or macOS Finder (<code>open -R</code>).</span>
              </li>
            </ul>
          </div>

          {/* v0.19.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.19.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Editor Font Size Zoom (Ctrl++/Ctrl+-/Ctrl+0 &amp; Ctrl+Mousewheel):</strong> Resize Markdown and code editor text live from 10 to 32 px in 1 px steps across WYSIWYG (body text, proportional headings, and task checkboxes) and CodeMirror (Raw Markdown, Mermaid code, and Excalidraw raw panes). Works reliably on German QWERTZ, US QWERTY, and Numpad layouts, keeps Excalidraw canvas zoom and modals isolated, shows a brief auto-hiding HUD pill, and upgrades <strong>Settings &rarr; Editor</strong> with a stepper, Reset button, and independent wheel and keyboard zoom toggles.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Local File Links, <code>file://</code> URIs &amp; Workspace File <code>@</code> Mentions:</strong> Bare Windows/UNC paths (including spaces) and <code>file://</code> URIs now work as clickable links in WYSIWYG and Raw modes. Pasting a local path auto-links it (converting files inside your workspace into portable relative links). The <code>@</code> autocomplete popover now includes a <strong>Files</strong> section for <code>.html</code>, <code>.pdf</code>, <code>.xlsx</code>, diagrams, and other workspace files, <strong>Ctrl+K</strong> accepts workspace files and pasted local paths, and <code>.html</code>/<code>.htm</code> files open cleanly in your default browser.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Isolated Preview Builds:</strong> Rolling preview pre-releases now publish as <code>agy-md-editor-preview</code> and <code>agy-md-editor-preview.exe</code> so preview builds run side-by-side with stable releases with an isolated Windows WebView2 <code>localStorage</code> profile.</span>
              </li>
            </ul>
          </div>

          {/* v0.18.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.18.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Tasks in Calendar Sidebar:</strong> Workspace Markdown tasks with due dates now appear in the Calendar sidebar with an amber <strong>Tasks</strong> toggle pill (and <strong>Settings &rarr; Calendar &rarr; Show Tasks in Calendar</strong>), amber mini-calendar dots on days with open tasks, an <strong>Overdue</strong> section at the top of Today&apos;s agenda, day ordering (Overdue &rarr; Events &rarr; Tasks with completed tasks muted below open ones &rarr; Dated Notes), direct checkbox toggling, jump-to-line navigation, and task matching in Calendar search and <strong>Upcoming 7d</strong>.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Inline Due-Date Editing &amp; Picker Popover:</strong> Add, reschedule, or clear a task&apos;s due date directly from the <strong>Tasks</strong> and <strong>Calendar</strong> sidebars via a compact popover with <strong>Today</strong>, <strong>Tomorrow</strong>, and <strong>Next Week</strong> presets, a mini-month date grid (respecting your week-start setting), and a <strong>Clear</strong> action. Edits preserve the line&apos;s existing due-date syntax and protected code/link spans; newly added due dates use the configurable <strong>Settings &rarr; Tasks &rarr; Default Due Date Format</strong> (<code>📅 YYYY-MM-DD</code>, <code>due:YYYY-MM-DD</code>, <code>@due(...)</code>, or <code>[due:: YYYY-MM-DD]</code>).</span>
              </li>
            </ul>
          </div>

          {/* v0.17.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.17.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Dated New Notes (Explorer &amp; Ctrl+N):</strong> Creating a new note via <strong>Explorer &rarr; New File</strong> pre-fills today&apos;s generated date prefix (e.g. <code>2026-12-19 - </code>) with the cursor placed at the end; pressing Enter without a title creates a date-only note (<code>2026-12-19.md</code>) and auto-increments on collision (<code>2026-12-19 (2).md</code>). <strong>Ctrl+N</strong>, Tab Bar <strong>+</strong>, and Empty State create dated tabs (<code>2026-12-19.md</code>) pre-filled for Save As.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Configurable New Note Template &amp; Settings Tab:</strong> Added a dedicated <strong>Settings &rarr; Notes</strong> tab with toggles for dated filenames and default template, Calendar date-format sync (or custom <code>YYYY/MM/DD</code> format), customizable filename pattern with live previews, a default YAML frontmatter + dated heading template (<code># {'{{date}} - {{title}}'}</code> that strips dangling separators cleanly when no title is provided), clickable placeholder chips (<code>{'{{title}}'}</code>, <code>{'{{date}}'}</code>, <code>{'{{time}}'}</code>, <code>{'{{weekday}}'}</code>, <code>{'{{year}}'}</code>, <code>{'{{month}}'}</code>, <code>{'{{day}}'}</code>), and prominent <strong>Reset to Default</strong> buttons.</span>
              </li>
            </ul>
          </div>

          {/* v0.16.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.16.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Dated Workspace Notes in Calendar:</strong> Markdown notes across your workspace whose filenames start with a date now appear directly inside the Calendar sidebar (with a purple dot on the mini-calendar, a compact <strong>Notes</strong> block below each day&apos;s meetings, cleaned titles with folder paths, and 1-click open in a tab — working across Selected Day, Upcoming 7d, Search, and even without iCal feeds configured).</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Configurable Note Date Format &amp; Quick Toggle:</strong> Added a <strong>Show Dated Notes in Calendar</strong> switch and <strong>Note Date Format</strong> selector under <strong>Settings &rarr; Calendar</strong> (presets <code>YYYY-MM-DD</code>, <code>YYYY_MM_DD</code>, <code>YYYYMMDD</code>, <code>DD.MM.YYYY</code>, <code>DD-MM-YYYY</code> plus custom <code>YYYY/MM/DD</code> patterns with a live filename preview), paired with a quick <strong>Notes</strong> toggle pill in the Calendar filter bar.</span>
              </li>
            </ul>
          </div>

          {/* v0.15.1 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.15.1</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Direct Calendar Event Link:</strong> Added an <strong>Open Event</strong> button in the Calendar sidebar and automatic <code>- **Event:** [Open in Calendar](...)</code> links (plus <code>{'{{event_link}}'}</code> placeholder) in generated notes and inserted snippets using explicit iCal <code>URL:</code> fields or Google Calendar event/day links.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Cleaner Inserted Event Snippets:</strong> Removed the redundant <code>- **Calendar:** ...</code> metadata line when inserting or copying calendar events into an existing note.</span>
              </li>
            </ul>
          </div>

          {/* v0.15.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.15.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span><strong>Workspace-Wide Tasks Summary Sidebar (<code>Ctrl+Alt+T</code>):</strong> Aggregates every Markdown checkbox (<code>- [ ]</code> / <code>- [x]</code>) across your workspace with a live clickable summary strip (<strong>Open</strong>, <strong>Overdue</strong>, <strong>Today</strong>, <strong>Done</strong>), an Activity Bar status dot (amber for open tasks, rose when overdue), click-to-jump to the exact source line, and in-place checkbox toggling synced with open editor tabs.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span><strong>Inline Metadata &amp; Nested Sub-Tasks:</strong> Automatically parses due dates (<code>📅 YYYY-MM-DD</code>, <code>due:YYYY-MM-DD</code>, <code>@due(...)</code>), priorities (<code>🔺/⏫/🔼/🔽</code>, <code>p0</code>&ndash;<code>p3</code>, <code>!highest</code>/<code>!high</code>/<code>!med</code>/<code>!low</code>), <code>#tags</code>, and <code>@people</code> links while ignoring inline code and URLs. Sub-tasks render indented under their parent when grouped by Note and show a parent-task breadcrumb in flat or alternate groupings.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span><strong>Grouping, Sorting, Filtering &amp; Search:</strong> Group by <strong>Note</strong>, <strong>Due Date</strong>, <strong>Priority</strong>, <strong>Person</strong>, <strong>Folder</strong>, or <strong>Flat List</strong>; sort by <strong>Modified</strong>, <strong>Due Date</strong>, <strong>Priority</strong>, <strong>Note A&ndash;Z</strong>, or <strong>Text A&ndash;Z</strong> (with Asc/Desc toggle and persisted preferences); and combine full-text search with Status, Current Note, Due, Priority, Person, Tag, and Folder filters plus interactive clickable <code>#tag</code>, priority, and <code>@person</code> pills.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span><strong>Per-Workspace Excluded Folders (Settings &rarr; Tasks):</strong> Exclude folders such as <code>Templates</code> or <code>Archive</code> per workspace (with global defaults, an in-app folder picker, and automatic remapping when folders are renamed or moved).</span>
              </li>
            </ul>
          </div>

          {/* v0.14.1 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.14.1</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Per-Workspace People Folder Setting &amp; Folder Picker:</strong> Configure a dedicated People folder path per workspace (falling back to a global default) under <strong>Settings &rarr; People</strong>, complete with a searchable in-app workspace folder dropdown (with <code>.md</code> file counts), native <strong>Browse...</strong> folder dialog, and live Markdown file count preview.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>People Sidebar Settings Shortcut &amp; Auto-Remap on Move:</strong> Added a Settings gear icon and clickable active folder indicator to the People sidebar header, and automatically keep the workspace People folder setting synced if you rename or move that folder (or an ancestor folder) in File Explorer.</span>
              </li>
            </ul>
          </div>

          {/* v0.14.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.14.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
                <span><strong>Markdown People Database (<code>People/</code>):</strong> Store people as plain Git-friendly Markdown files with YAML frontmatter (name, role, org, email, aliases, tags) in a configurable workspace folder (<strong>Settings &rarr; People</strong>). Renaming or moving a person file automatically updates all incoming links across your workspace.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
                <span><strong>Unified Inline <code>@</code> Mention Picker &amp; WYSIWYG Pills:</strong> Type <code>@</code> in WYSIWYG or Raw mode to open a cursor-anchored popover listing People first and Workspace Notes below, including one-step <strong>Create person</strong> for new names. Inserts standard relative links (<code>[@Name](People/Name.md)</code>) styled as interactive indigo pills with profile hover cards, while <code>Ctrl+K</code> remains available for custom note/web links.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
                <span><strong>People Sidebar &amp; Action-Item Tracking (<code>Ctrl+Alt+P</code>):</strong> Browse, filter, and sort people (including an <strong>Open Tasks</strong> filter), inspect backlinks grouped by note and section with click-to-jump, and check or uncheck <code>- [ ]</code> action items mentioning a person directly from the sidebar.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
                <span><strong>Co-Mentions &amp; Interactive Relationship Graph:</strong> Automatically maps people who appear in the same notes or reference each other in profiles, with an interactive force-directed SVG graph (drag, pan, zoom, color by Org/Tag/Person, filter by shared notes) and clickable edges revealing the exact notes connecting any two people.</span>
              </li>
            </ul>
          </div>

          {/* v0.13.4 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.13.4</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Attendee Strikethrough &amp; Participation Sorting:</strong> Attendees in generated notes (<code>{'{{attendees_list}}'}</code>, <code>{'{{attendees}}'}</code>), Insert/Copy snippets, and the Calendar sidebar are now sorted by participation (Accepted &rarr; Maybe &rarr; No reply &rarr; Declined), with declined attendees struck through (<code>~~Name~~</code>) and tentative/unanswered attendees tagged as <em>(Maybe)</em> / <em>(No reply)</em>.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>German &amp; English Google Meet Footer Cleanup:</strong> Automatically strips German and English Google Meet dial-in boilerplate (<code>Über Google Meet teilnehmen</code>, <code>Oder telefonisch</code>, <code>Weitere Telefonnummern</code>, <code>Weitere Informationen zu Meet</code>) from imported descriptions while preserving the extracted join link.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Live Background File Reload &amp; Reload Button (<code>Ctrl+Shift+R</code>):</strong> Improved file watcher with trailing-edge debounce and atomic temp-rename detection, added window-focus and background disk polling so external/AI edits automatically update clean tabs (including on cloud mounts and in Raw mode without false dirty flags), added a conflict banner when a dirty tab changes on disk, and added a <strong>Reload</strong> button in the top bar and <strong>File</strong> menu.</span>
              </li>
            </ul>
          </div>

          {/* v0.13.3 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.13.3</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>RSVP Filtering (Hide Declined Events):</strong> Calendar agenda, mini-calendar dots, search, and next-meeting jump now hide declined (&ldquo;No&rdquo;) invites by default, showing only accepted, maybe, unanswered, and solo/organized events. Toggle <strong>Show Declined Events</strong> anytime under <strong>Settings &rarr; Calendar</strong>.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>RSVP Status Indicators &amp; Auto Email Detection:</strong> Automatically detects your email from Google Calendar URLs and <code>X-WR-CALNAME</code> (with an optional per-calendar <strong>My Email</strong> override in Settings), adds visual badges (green check for Accepted, amber dashed <strong>Maybe</strong>, dashed <strong>No reply</strong>), shows attendee response icons in expanded cards, and exposes <code>{'{{rsvp}}'}</code> for note templates.</span>
              </li>
            </ul>
          </div>

          {/* v0.13.2 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.13.2</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Jump to Current / Next Meeting:</strong> Clicking <strong>Selected Day</strong>, <strong>Today</strong>, or opening the Calendar sidebar now jumps directly to the current or next upcoming meeting (with live <strong>Now</strong> / <strong>Next</strong> badges and muted past events for today).</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Hide Untitled Events:</strong> Blank calendar blocks without a title (previously shown as <code>(Untitled Event)</code>) are now filtered out in both the iCal parser and the sidebar.</span>
              </li>
            </ul>
          </div>

          {/* v0.13.1 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.13.1</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Large Google Workspace &amp; Secret iCal Feed Fix:</strong> Raised HTTP feed timeout to 90s (75s header wait) and feed size cap to 50 MB so large multi-year Google Calendar <code>basic.ics</code> exports finish generating without timing out, and added <code>ETag</code> / <code>If-Modified-Since</code> (<code>304 Not Modified</code>) caching for fast subsequent syncs.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Secret URL Privacy &amp; Windows Timezones:</strong> Redacted private iCal tokens from sync error messages and masked them in the Settings feed list, surfaced sync errors directly in the Calendar warning banner, and embedded Go <code>time/tzdata</code> so IANA timezones resolve accurately on Windows.</span>
              </li>
            </ul>
          </div>

          {/* v0.13.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.13.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>iCal Calendar Sidebar (<code>Ctrl+Alt+K</code>):</strong> Added a dedicated Calendar panel in the left activity bar with a mini month grid, colored event dots, Selected Day and Upcoming 7d views, event search, and per-calendar visibility toggles.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Multi-Calendar Sync &amp; RFC 5545 Engine:</strong> Connect multiple remote <code>.ics</code> / <code>webcal://</code> URLs (Google, Outlook, Nextcloud, Apple iCloud) and local <code>.ics</code> files. Supports recurring events (<code>RRULE</code>, <code>EXDATE</code>, <code>RECURRENCE-ID</code>), Windows/IANA timezones, HTML &amp; Teams/Zoom/Meet boilerplate cleanup, join-link extraction, global private storage outside workspace Git repos, and local disk caching for offline viewing.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>One-Click Meeting Notes &amp; Custom Templates:</strong> Create or open event notes directly from any calendar item using a customizable target folder, filename pattern, and YAML frontmatter Markdown template in <strong>Settings &rarr; Calendar</strong>, or insert/copy a clean Markdown summary at the cursor in WYSIWYG or Raw mode.</span>
              </li>
            </ul>
          </div>

          {/* v0.12.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.12.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Guided First-Start Workspace Setup:</strong> Fresh launches (or missing previous workspaces) now open a guided setup modal instead of loading the executable directory. Open an existing folder, create a new workspace with an optional starter <code>Welcome.md</code> note, or clone a Git repository directly into a chosen folder — or skip into a clean No Workspace state.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Portrait Startup Size &amp; Window Memory:</strong> New installs open at <code>950 × 1280</code> (automatically clamped on smaller displays, with minimum size lowered to <code>600 × 600</code>). Closing the app now saves your last window size, screen position, and maximized state in <code>config.json</code> and restores them on relaunch.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>In-App User Guide:</strong> Added a searchable 7-section <strong>How to Use / User Guide</strong> modal under <strong>Help</strong> (and linked from first-start setup) covering workspaces, Markdown editing, links &amp; images, Mermaid &amp; Excalidraw diagrams, Explorer &amp; Search, Git, and PDF printing, with quick-action buttons to jump to Shortcuts, Settings, or Workspace Setup.</span>
              </li>
            </ul>
          </div>

          {/* v0.11.2 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.11.2</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Security &amp; Desktop Hardening:</strong> Enforced fail-closed SHA-256 updater checksum and redirect host checks, hardened Git CLI invocations against option injection, hidden Windows <code>git.exe</code> console flashes, native Windows Recycle Bin deletion (so deleted files never land in Git), and resolved all production <code>npm audit</code> advisories.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Data Safety &amp; Settings Reliability:</strong> Added dirty-tab save/confirm guards on Quit, Switch Workspace, Close Tab, and Close Others; routed manual Untitled saves to Save As without duplicate tabs; added a top-level React ErrorBoundary; and wired Auto-Save Trigger (Blur/Debounced), Default Workspace Folder, Git Auto-Refresh, and Global Search line jump.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Editor, Search &amp; UI Polish:</strong> Deduplicated <code>Ctrl+S</code>, fixed zero-match Global Search crash and 64 KB line truncation, preserved multiline HTML comments and fenced code blocks, fixed <code>%</code>/<code>#</code>/<code>?</code> relative links and Windows path copy/title bugs, added <code>New File</code> &amp; <code>Close Tab</code> to the File menu, unified <code>Esc</code> modal dismissal, removed retired webapp artifacts, and expanded Go + Vitest automated test coverage.</span>
              </li>
            </ul>
          </div>

          {/* v0.11.1 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.11.1</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Lossless Blank-Line Preservation:</strong> Extra blank lines are no longer stripped when saving in WYSIWYG mode. Plain <code>\n</code> blank lines are preserved everywhere in the file (between blocks, at the top and bottom, after YAML frontmatter, and inside blockquotes) and remain editable empty lines in WYSIWYG.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Task List Spacing &amp; Paste Fidelity:</strong> Tight task lists stay tight, while intentional single or multiple blank lines between list and task items are preserved on load, edit, paste, and save.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Print Preview &amp; PDF Parity:</strong> Extra blank lines are rendered in Print Preview and PDF export so printed documents match WYSIWYG spacing.</span>
              </li>
            </ul>
          </div>

          {/* v0.11.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.11.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Collapsible "Recent" Section in File Explorer:</strong> Tracks up to 20 most recently used files per workspace (updated on open, tab switch, and save) with file-type icons, relative timestamps, hover <strong>Pin / Unpin</strong> to keep favorites at the top, hover remove, and <strong>Clear</strong> (preserving pinned favorites).</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Recent-First Quick Open (<kbd>Ctrl+Shift+P</kbd>) &amp; File → Open Recent:</strong> Quick Open immediately shows Pinned &amp; Recent files at the top before typing, and <strong>File → Open Recent</strong> provides a flyout list with folder subtitles and one-click clear.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Reopen Last Closed Tab (<kbd>Ctrl+Shift+T</kbd>) &amp; Automatic Sync:</strong> Reopen recently closed tabs in order (also available in <strong>File → Open Recent</strong> and documented in <kbd>F1</kbd>), with automatic path remapping on rename/move and pruning of deleted files.</span>
              </li>
            </ul>
          </div>

          {/* v0.10.1 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.10.1</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Copy PNG to Clipboard &amp; Download PNG Everywhere:</strong> Added one-click <strong>Copy PNG</strong> and <strong>Download PNG</strong> buttons directly on inline <code>```mermaid</code> blocks, embedded diagrams, the fullscreen Zoom Lightbox, and standalone Mermaid &amp; Excalidraw tabs.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Native Cross-Platform PNG Clipboard:</strong> Added native Go clipboard support on Windows and Linux (Wayland/X11) with Web Clipboard fallback so copied diagram images paste cleanly into Teams, Word, PowerPoint, Slack, and notes.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Hardened Mermaid → PNG Rasterization:</strong> Replaced leftover <code>&lt;foreignObject&gt;</code> labels and repaired HTML tags before canvas export with UTF-8 safe encoding so all Mermaid diagram types and Unicode/German characters export cleanly to PNG.</span>
              </li>
            </ul>
          </div>

          {/* v0.10.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.10.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Standalone Mermaid Diagram Viewer &amp; Editor (<code>.mmd</code>, <code>.mermaid</code>):</strong> Opens in Preview mode with quick toggles to Split (Code + Live Preview) and Code modes, smooth scroll-wheel zoom, drag-to-pan, Fit-to-View, Dark/Light canvas toggle, non-blocking syntax error banner, Copy SVG, and native SVG/PNG export.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Standalone Excalidraw Viewer &amp; Full Interactive Canvas (<code>.excalidraw</code> &amp; Obsidian <code>.excalidraw.md</code>):</strong> Opens in safe View mode with 1-click Edit unlock and Raw source inspection, bundled offline fonts, Dark/Light canvas toggle, Copy SVG, and SVG/PNG export. Full round-trip saving for Obsidian <code>.excalidraw.md</code> preserves YAML frontmatter, syncs <code># Text Elements</code>, and retains original <code>compressed-json</code> or <code>json</code> encoding.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Inline Markdown Diagrams &amp; Fullscreen Zoom Lightbox:</strong> Renders fenced <code>```mermaid</code> blocks inline (with Edit Code toggle) as well as Markdown (<code>![](...)</code>) and Obsidian wikilink (<code>![[...]]</code>) diagram embeds with live auto-refresh. Click any inline diagram or press <strong>Zoom</strong> to open a fullscreen 600% pan &amp; zoom viewer.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Print Preview, Explorer &amp; Link Safety:</strong> Added diagram rendering to <strong>Print / Save as PDF (<kbd>Ctrl+P</kbd>)</strong>, distinct Mermaid/Excalidraw icons across Explorer, Tabs, and Quick Open, quick-create actions for new diagrams with starter templates, and link-rewriter protection for <code>.excalidraw.md</code> files.</span>
              </li>
            </ul>
          </div>

          {/* v0.9.1 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.9.1</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Fixed List Switching Shortcuts (<kbd>Ctrl+Shift+7</kbd> / <kbd>8</kbd> / <kbd>9</kbd>):</strong> Matched physical key codes so switching between Numbered, Bullet, and Checklist items works reliably across German QWERTZ, US QWERTY, and other keyboard layouts in both WYSIWYG and Raw Markdown modes.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Searchable Keyboard Shortcuts Modal (<kbd>F1</kbd>):</strong> Added <strong>Help → Keyboard Shortcuts</strong> with live search across actions, descriptions, and key combinations plus category filters.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Shortcut Conflict Cleanup:</strong> Rebound Strikethrough to <kbd>Ctrl+Shift+X</kbd> and Code Block to <kbd>Ctrl+Shift+E</kbd>, wired <kbd>Ctrl+Shift+O</kbd> (Open Workspace) and <kbd>Ctrl+Q</kbd> (Quit), and added strict modifier guards to prevent cross-triggers.</span>
              </li>
            </ul>
          </div>

          {/* v0.9.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.9.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Print &amp; Save as PDF (<kbd>Ctrl+P</kbd>):</strong> Added an in-app Print Preview modal wired to the native Linux (WebKitGTK) and Windows (WebView2) print dialogs for clean paper output and vector PDFs, accessible from <strong>File → Print / Save as PDF...</strong>.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Persisted Print Layout &amp; Theme Controls:</strong> Switch between Light paper and Dark PDF themes, configure paper size (A4 / Letter), orientation, margins, and font scale, and toggle optional title/date headers, YAML frontmatter properties, Raw Markdown source output, and folded chapter handling.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Clean Print Typography &amp; Page Breaks:</strong> Strips editor chrome and HTML comments (including <code>gtid</code> badges), supports <code>&lt;!-- pagebreak --&gt;</code> manual page breaks, soft-wraps long code lines, repeats table headers across pages, and prevents orphaned headings.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Updated Shortcuts:</strong> Reassigned <kbd>Ctrl+P</kbd> to Print / Save as PDF and moved Quick Open fuzzy file search to <kbd>Ctrl+Shift+P</kbd>.</span>
              </li>
            </ul>
          </div>

          {/* v0.8.1 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.8.1</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Fixed Find &amp; Replace Popup Positioning:</strong> Anchored the in-file Find &amp; Replace bar to the editor viewport instead of the scrollable document container so it stays fixed at the top-right while scrolling in both WYSIWYG and Raw Markdown modes.</span>
              </li>
            </ul>
          </div>

          {/* v0.8.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.8.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Explorer Drag-and-Drop &amp; Move Picker:</strong> Move files and folders by dragging directly in the file tree (with auto-expanding collapsed folders on hover and root drop zone) or via the right-click <strong>Move to...</strong> fuzzy folder picker, with built-in collision and self-move guards.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Automatic Markdown Link Rewriting:</strong> Moving or renaming notes and folders automatically updates incoming and outgoing relative Markdown links across the workspace, preserves anchors and URL encoding, skips code blocks, and syncs open tabs cleanly.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Inline Create &amp; Rename in Folders:</strong> Added right-click <strong>New File</strong> and <strong>New Folder</strong> on folders and replaced browser prompts with inline tree inputs (defaulting extensionless files to <code>.md</code> while preserving explicit extensions like <code>.txt</code>) plus <code>F2</code> inline rename.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Explorer File Sorting &amp; Live Filter:</strong> Added a persisted file sort menu (Name A–Z / Z–A, Modified Newest / Oldest) that always keeps folders sorted A–Z at the top, plus an always-visible filename filter box right below the Explorer header.</span>
              </li>
            </ul>
          </div>

          {/* v0.7.9 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.7.9</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Corporate-Network Auto-Updater Fallback:</strong> Added automatic fallback to <code>github.com/.../releases/latest</code> when <code>api.github.com</code> returns HTTP 403/429 on shared corporate IPs or restricted proxies.</span>
              </li>
            </ul>
          </div>

          {/* v0.7.8 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.7.8</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Offline EN + DE Spellcheck Fix:</strong> Fixed Vite/Rollup ESM interop for <code>hunspell-asm</code> and <code>nanoid</code> v3 so Hunspell WASM loads cleanly in production builds while keeping 0 npm audit vulnerabilities, and ensured spellcheck decorations refresh immediately once the editor initializes.</span>
              </li>
            </ul>
          </div>

          {/* v0.7.7 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.7.7</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Pure Markdown &amp; Zero False Unsaved State:</strong> Opening externally created <code>.md</code> files no longer marks them dirty or rewrites them on save; toggling to Raw Markdown on an untouched file displays the exact bytes from disk, and undoing back to the initial state cleanly restores the saved state.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Full H1–H6 Support &amp; Format Preservation:</strong> Enabled all six standard Markdown heading levels (<code>#</code> through <code>######</code>) in WYSIWYG mode, and preserved original YAML frontmatter spacing, line endings (CRLF/LF), and trailing newlines on save.</span>
              </li>
            </ul>
          </div>

          {/* v0.7.6 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.7.6</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Remember Scroll &amp; Cursor Position per Open Tab:</strong> Switching between open tabs now preserves your exact scroll position, cursor position, and WYSIWYG/Raw mode; closing and reopening a file still starts cleanly at the top.</span>
              </li>
            </ul>
          </div>

          {/* v0.7.5 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.7.5</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Fix Opening URLs Containing $, (), ~, or ;:</strong> Switched OpenURL from Wails's overly strict shell-character validator to direct OS browser launch (ShellExecute on Windows, xdg-open on Linux) with strict http/https/mailto scheme validation so Workday, Wikipedia, and SharePoint links open reliably.</span>
              </li>
            </ul>
          </div>

          {/* v0.7.4 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.7.4</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Cleaner File Explorer Rows:</strong> Removed the right-side hover action buttons on files and folders so filenames use 100% of the sidebar width without empty trailing space (all actions remain available via the right-click context menu).</span>
              </li>
            </ul>
          </div>

          {/* v0.7.3 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.7.3</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Fix File &amp; Help Dropdown Menus:</strong> Removed overflow-hidden clipping on the top header bar so File and Help dropdown menus render cleanly over the editor again.</span>
              </li>
            </ul>
          </div>

          {/* v0.7.2 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.7.2</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Fix Pasting Dates into Bullet &amp; Task Lists:</strong> Pasting dates like "02. Dez 2026" (via Ctrl+V or right-click Paste) into bullet lists, task lists, or blockquotes now inserts the full date intact instead of stripping the leading day number.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>List-Aware Date Preservation on Load/Save:</strong> Markdown files containing "- 02. Dez 2026" or "- [ ] 02. Dez 2026" now round-trip cleanly without turning into nested ordered lists.</span>
              </li>
            </ul>
          </div>

          {/* v0.7.1 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.7.1</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Mouse-Resizable Sidebars:</strong> Drag the vertical divider on the left sidebar (Explorer, Search, Git) and the right Outline sidebar to resize freely, with widths persisted in localStorage and double-click to reset to default.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Single-Line Responsive Top Bar:</strong> Header action buttons (Auto-Save, Find File, Outline, Update) now collapse cleanly to compact icon-only controls on narrow windows so labels never wrap onto two lines.</span>
              </li>
            </ul>
          </div>

          {/* v0.7.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.7.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Right-Side Collapsible Outline Sidebar (Ctrl+Alt+O):</strong> Obsidian-style heading outline for both WYSIWYG and Raw Markdown modes with live updates, quick keyword filter, smooth click-to-jump (auto-unfolding collapsed chapters), active-heading tracking on scroll/cursor, and remembered open/closed state.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Search Overview Ruler (Ctrl+F):</strong> VS Code-style vertical marker strip on the right edge of the editor showing proportional amber tick marks for every search match (active match in orange), clickable to jump directly to any match in both WYSIWYG and Raw modes.</span>
              </li>
            </ul>
          </div>

          {/* v0.6.6 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.6.6</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Properties Box Collapsed by Default:</strong> The YAML Frontmatter / Properties card at the top of Markdown notes now starts collapsed whenever you open a note (and still expands automatically when clicking "+ Properties" to create new frontmatter).</span>
              </li>
            </ul>
          </div>

          {/* v0.6.5 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.6.5</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Full Link URL Hover Tooltip:</strong> Hovering over any external URL or internal workspace note link in WYSIWYG mode displays an instant dark floating tooltip with the complete wrapped URL or resolved note path (read-only, non-intrusive).</span>
              </li>
            </ul>
          </div>

          {/* v0.6.4 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.6.4</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Security Hardening &amp; Zero npm Vulnerabilities:</strong> Tightened workspace path boundary checks (preventing sibling-prefix traversal), restricted OpenURL to http/https/mailto schemes, added SHA-256 checksum verification to the auto-updater, and resolved all npm audit vulnerabilities.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Stability &amp; Codebase Cleanup:</strong> Fixed filesystem watcher goroutine leak on workspace switches, removed legacy pre-Wails server code and unused dependencies, and added unit tests for workspace, updater, and watcher packages.</span>
              </li>
            </ul>
          </div>

          {/* v0.6.3 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.6.3</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Open Any File (Cross-Platform Fix):</strong> File &rarr; Open File... (Ctrl+O) now cleanly opens and saves files both inside and outside the active workspace on Windows and Linux, with proper Windows path normalization and clean tab titles.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Zero-Dependency Git Pull:</strong> Pull from Remote now works for public HTTPS repositories via pure-Go go-git/v5 even when git is not installed or not in %PATH%, automatically refreshing the workspace file tree.</span>
              </li>
            </ul>
          </div>

          {/* v0.6.2 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.6.2</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Date Lines Preserved (No Accidental Numbered Lists):</strong> Typing dates like "01. Dez 2026", "15. Januar 2026", or "# 01. Dez 2026" no longer converts them into ordered lists during live typing or when loading Markdown files.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Editor Right-Click Context Menu:</strong> Right-clicking links or text in WYSIWYG and Raw Markdown modes now opens a dark context menu with Open Link, Copy Link URL, Copy Link Text, Remove Link, Cut, Copy, Paste, and Select All (combined with spellcheck suggestions on misspelled words).</span>
              </li>
            </ul>
          </div>

          {/* v0.6.1 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.6.1</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Zero-Dependency Git Clone &amp; Read-Only Graph:</strong> Added pure-Go fallback (go-git/v5) and Windows standard-path Git detection so cloning public GitHub URLs and viewing Status/Graph works even when git.exe is not installed or not in %PATH%.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Smart GitHub URL Normalization:</strong> Paste any bare GitHub URL (with or without .git, or copied from /tree/main, /issues, etc.) and clone directly.</span>
              </li>
            </ul>
          </div>

          {/* v0.6.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.6.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">December 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Clone from GitHub URL &amp; Remote Management:</strong> Clone a GitHub repository directly into the open folder (with 1-click subfolder fallback when non-empty), view the active origin URL with Copy / Open on GitHub actions, and edit or add remotes inline.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Read-Only Git Graph (Branches &amp; Versions):</strong> New Graph tab in Source Control displaying an SVG branch/merge commit tree, branch badges, version tag pills, click-to-expand commit details (author, full hash, changed files), and incremental history loading.</span>
              </li>
            </ul>
          </div>

          {/* v0.5.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.5.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">November 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>In-App GitHub Auto-Updater:</strong> Automatically checks GitHub Releases on startup (configurable in Settings &rarr; General) and via Help &rarr; Check for Updates..., showing a subtle top-bar pill when a newer version is available.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>One-Click Download &amp; Restart:</strong> Streams the latest Linux or Windows binary directly from GitHub Releases with a live progress bar, auto-saves dirty tabs, safely swaps the executable in place, and relaunches automatically.</span>
              </li>
            </ul>
          </div>

          {/* v0.4.6 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.4.6</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">November 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Collapsible Headlines &amp; Chapters (WYSIWYG):</strong> Obsidian-style hover chevron (▾ / ▸) in the left margin of H1–H6 headings with a subtle "…" indicator pill when folded, zero Markdown file pollution, and automatic unfolding on Ctrl+F search hits.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Per-File Fold Persistence &amp; Fold All Toggle:</strong> Remembers collapsed chapters per note across restarts in localStorage, plus a toolbar button to Collapse/Expand All chapters at once.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Raw Markdown Folding:</strong> Enabled CodeMirror 6 fold gutter and fold shortcuts in Raw Markdown mode.</span>
              </li>
            </ul>
          </div>

          {/* v0.4.5 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.4.5</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">November 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Open Links in Default Browser:</strong> Clicking external links (http/https/mailto/www) now opens them in a new tab in your OS default browser via Wails BrowserOpenURL, with auto-linking enabled for bare URLs.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Nested Sub-Checkboxes Fix:</strong> Fixed parent checkboxes centering vertically across sub-items; checkboxes now align cleanly to the top line with indented sub-checkboxes, subtle vertical guide lines, and independent strikethrough.</span>
              </li>
            </ul>
          </div>

          {/* v0.4.4 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.4.4</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">November 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Find &amp; Replace in File (Ctrl+F / Ctrl+H):</strong> Floating VS Code-style search &amp; replace bar in both WYSIWYG and Raw Markdown modes with live match highlighting, match counter, case-sensitive toggle, and Replace / Replace All.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Single-Row Responsive Editor Toolbar:</strong> Toolbar never wraps onto two lines on narrow windows — smoothly shrinks labels and collapses secondary controls into a compact dropdown menu.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Cleaner UI:</strong> Removed the unused Ask AI button/drawer and the redundant top-right copy icon from the tab bar.</span>
              </li>
            </ul>
          </div>

          {/* v0.4.3 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.4.3</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">November 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Smart Typography (Space-Triggered):</strong> Automatically converts arrows (--&gt; / -&gt; →, &lt;-- / &lt;- ←, &lt;-&gt; ↔, =&gt; ⇒, &lt;=&gt; ⇔), dashes (-- –, --- —, ... …), math (&gt;= ≥, &lt;= ≤, != ≠, ~= ≈, +/- ±, 1920x1080 → 1920×1080), and symbols ((c) ©, (r) ®, (tm) ™, 1/2 ½) on Space in WYSIWYG mode.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Smart Typography Toggle:</strong> Configurable on/off setting in Settings → Editor, with Ctrl+Z undo support and automatic skipping inside code blocks and HTML comments.</span>
              </li>
            </ul>
          </div>

          {/* v0.4.2 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.4.2</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">November 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Clean Tight Task Lists:</strong> Fixed tiptap-markdown inserting blank lines between every todo item; task lists now serialize cleanly as tight lists.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Clean Empty Checkboxes:</strong> Fixed empty checkboxes escaping to \[ \]; they now stay clean [ ] and automatically heal previously escaped checkboxes on load.</span>
              </li>
            </ul>
          </div>

          {/* v0.4.1 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.4.1</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">November 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Real Hunspell WASM Spellchecker:</strong> Upgraded from nspell to full C++ Hunspell WebAssembly so German words and compound nouns (e.g. Eingruppierung, Servicezeiten, Vorbereitung) validate accurately alongside English.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Escaped HTML Comment &amp; Google Task ID Fix:</strong> Automatically recognizes both raw and previously escaped HTML comments (like gtid tags), rendering them as compact dimmed badges and excluding them from spellchecking.</span>
              </li>
            </ul>
          </div>

          {/* v0.4.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.4.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">November 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Simultaneous English + German Spellcheck:</strong> Built-in offline EN &amp; DE spell checking with right-click suggestions, personal dictionary, and language switcher in Settings.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Enhanced Markdown Styling &amp; HTML Comments:</strong> Obsidian/One Dark color hierarchy for headings, bold, italic, and code; sync tags like gtid collapse to subtle dimmed pills while regular comments render in muted green.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>CodeMirror 6 Raw Markdown Mode:</strong> Upgraded raw mode with matching dark syntax highlighting, green/dimmed HTML comments, @ linking, and Ctrl+V image paste.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Open Non-Text Files in OS Default App:</strong> Clicking PDFs, images, or office files in the Explorer opens them with your operating system default app.</span>
              </li>
            </ul>
          </div>

          {/* v0.3.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.3.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">November 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Paste Images from Clipboard:</strong> Pasting screenshots or images directly (Ctrl+V) saves them into workspace assets and renders inline live.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Explorer State Persistence:</strong> All folders expanded by default, with new "Collapse All" & "Expand All" toolbar controls, remembering folder states across restarts.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Clean Frontmatter Handling:</strong> Properties card only displays when YAML frontmatter exists; added "+ Properties" button to easily add frontmatter.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Unified Windows Dark Theme:</strong> Removed native Win32 white menu bar on Windows; dark in-app menu bar now unified across all operating systems.</span>
              </li>
            </ul>
          </div>

          {/* v0.2.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 flex items-center justify-center ring-4 ring-zinc-900">
              <CheckCircle2 className="w-2.5 h-2.5 text-zinc-300" />
            </div>

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">v0.2.0</h3>
            </div>
            <p className="text-zinc-400 text-[11px]">November 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Pure Standalone Desktop App:</strong> Replaced HTTP server and browser dependence with Wails v2 (WebKitGTK on Linux, WebView2 on Windows) running with 0 network ports.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Application Menu Bar:</strong> File, Settings, and Help dropdown menus with full keyboard accelerators.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Native OS Dialogs:</strong> Native directory chooser, Open File dialog, and Save As dialog.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Full Preferences Modal:</strong> Configurable Auto-Save mode, editor font size, line numbers, and Git settings.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Auto-Save on Blur:</strong> Automatically saves tabs when losing focus with manual toggle switch.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                <span><strong>Note Linking:</strong> Quick insert internal note links using <code>@</code> or <kbd>Ctrl+K</kbd>.</span>
              </li>
            </ul>
          </div>

          {/* v0.1.0 */}
          <div className="relative pl-6 border-l-2 border-zinc-700 space-y-2">
            <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-zinc-700 ring-4 ring-zinc-900" />

            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-zinc-300">v0.1.0</h3>
              <span className="text-zinc-500 text-[10px] font-mono">Initial Prototype</span>
            </div>
            <p className="text-zinc-500 text-[11px]">November 2026</p>

            <ul className="space-y-1.5 pt-1 text-zinc-400">
              <li className="flex items-start gap-2">
                <span className="text-zinc-500">•</span>
                <span>WYSIWYG TipTap Markdown editor with YAML frontmatter visual card.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-zinc-500">•</span>
                <span>Workspace file tree with live file-system watcher.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-zinc-500">•</span>
                <span>Quick Open fuzzy file search (<kbd>Ctrl+P</kbd>).</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-zinc-500">•</span>
                <span>Git sidebar with status, commit, push, and pull actions.</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-zinc-950/60 border-t border-zinc-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
