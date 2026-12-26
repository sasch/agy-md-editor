import React, { useState, useRef, useEffect } from 'react';
import {
  FileText,
  Save,
  Search,
  Info,
  History,
  ExternalLink,
  LogOut,
  FolderTree,
  Copy,
  File,
  Folder,
  FolderSearch,
  FolderOpen,
  Download,
  Printer,
  Keyboard,
  Workflow,
  PenTool,
  Clock,
  ChevronRight,
  Pin,
  RotateCcw,
  Trash2,
  Bookmark,
  FilePlus,
  X,
  BookOpen,
  RefreshCw,
} from 'lucide-react';
import { RecentFileEntry } from '../../utils/recentFiles';
import { isExcalidrawFile, isMermaidFile } from '../../utils/diagramFiles';

interface MenuBarProps {
  onNewFile?: () => void;
  onCloseTab?: () => void;
  onOpenFile: () => void;
  onQuickOpen: () => void;
  onNewMermaidDiagram?: () => void;
  onNewExcalidrawDrawing?: () => void;
  recentFiles?: RecentFileEntry[];
  onOpenRecent?: (path: string) => void;
  onClearRecent?: () => void;
  onReopenClosedTab?: () => void;
  canReopenClosedTab?: boolean;
  onSave: () => void;
  onSaveAs: () => void;
  onReloadFile?: () => void;
  onPrint?: () => void;
  onOpenWorkspace: () => void;
  onExit: () => void;
  onOpenSettings: () => void;
  onOpenUserGuide: () => void;
  onOpenAbout: () => void;
  onOpenVersionHistory: () => void;
  onOpenKeyboardShortcuts: () => void;
  onCheckForUpdates: () => void;
  onOpenGitHubIssues: () => void;
  onCopyFileName?: () => void;
  onCopyRelativePath?: () => void;
  onCopyFullPath?: () => void;
  onRevealInExplorer?: () => void;
  onRevealInFileManager?: () => void;
  canRevealInExplorer?: boolean;
  canRevealInFileManager?: boolean;
  onTogglePinNote?: () => void;
  onBookmarkNote?: () => void;
  canPinOrBookmark?: boolean;
  isActiveTabPinned?: boolean;
  isActiveTabBookmarked?: boolean;
  hasActiveTab?: boolean;
}

export const MenuBar: React.FC<MenuBarProps> = ({
  onNewFile,
  onCloseTab,
  onOpenFile,
  onQuickOpen,
  onNewMermaidDiagram,
  onNewExcalidrawDrawing,
  recentFiles = [],
  onOpenRecent,
  onClearRecent,
  onReopenClosedTab,
  canReopenClosedTab = false,
  onSave,
  onSaveAs,
  onReloadFile,
  onPrint,
  onOpenWorkspace,
  onExit,
  onOpenSettings,
  onOpenUserGuide,
  onOpenAbout,
  onOpenVersionHistory,
  onOpenKeyboardShortcuts,
  onCheckForUpdates,
  onOpenGitHubIssues,
  onCopyFileName,
  onCopyRelativePath,
  onCopyFullPath,
  onRevealInExplorer,
  onRevealInFileManager,
  canRevealInExplorer = false,
  canRevealInFileManager = false,
  onTogglePinNote,
  onBookmarkNote,
  canPinOrBookmark = false,
  isActiveTabPinned = false,
  isActiveTabBookmarked = false,
  hasActiveTab,
}) => {
  const [openMenu, setOpenMenu] = useState<'file' | 'settings' | 'help' | null>(null);
  const [isRecentSubmenuOpen, setIsRecentSubmenuOpen] = useState(false);
  const menuBarRef = useRef<HTMLDivElement>(null);

  // Close menus on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setIsRecentSubmenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (openMenu !== 'file') {
      setIsRecentSubmenuOpen(false);
    }
  }, [openMenu]);

  const handleAction = (action?: () => void) => {
    setOpenMenu(null);
    setIsRecentSubmenuOpen(false);
    if (action) action();
  };

  const hasUnpinnedRecent = recentFiles.some((entry) => !entry.pinned);

  return (
    <div ref={menuBarRef} className="relative flex items-center text-xs select-none">
      {/* File Menu */}
      <div className="relative">
        <button
          onClick={() => setOpenMenu(openMenu === 'file' ? null : 'file')}
          className={`px-2 py-1 rounded transition-colors ${
            openMenu === 'file'
              ? 'bg-zinc-800 text-white'
              : 'text-zinc-300 hover:text-white hover:bg-zinc-800/60'
          }`}
        >
          File
        </button>

        {openMenu === 'file' && (
          <div className="absolute left-0 top-full mt-1 w-72 bg-zinc-900 border border-zinc-700/80 rounded-md shadow-2xl py-1 z-50 animate-in fade-in zoom-in-95 duration-100">
            {onNewFile && (
              <button
                onClick={() => handleAction(onNewFile)}
                className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <FilePlus className="w-3.5 h-3.5 text-emerald-400" />
                  <span>New File</span>
                </span>
                <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+N</kbd>
              </button>
            )}

            <button
              onClick={() => handleAction(onOpenFile)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <span className="flex items-center gap-2">
                <FileText className="w-3.5 h-3.5 text-blue-400" />
                <span>Open File...</span>
              </span>
              <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+O</kbd>
            </button>

            <button
              onClick={() => handleAction(onQuickOpen)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-zinc-400" />
                <span>Quick Open...</span>
              </span>
              <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+Shift+P</kbd>
            </button>

            {/* Open Recent Submenu */}
            {onOpenRecent && (
              <div
                className="relative"
                onMouseEnter={() => setIsRecentSubmenuOpen(true)}
                onMouseLeave={() => setIsRecentSubmenuOpen(false)}
              >
                <button
                  type="button"
                  onClick={() => setIsRecentSubmenuOpen((prev) => !prev)}
                  className={`w-full px-3 py-1.5 flex items-center justify-between transition-colors ${
                    isRecentSubmenuOpen
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-300 hover:text-white hover:bg-zinc-800'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-sky-400" />
                    <span>Open Recent</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
                </button>

                {isRecentSubmenuOpen && (
                  <div className="absolute left-full top-0 ml-0.5 w-80 bg-zinc-900 border border-zinc-700/80 rounded-md shadow-2xl py-1 z-50">
                    {recentFiles.length > 0 ? (
                      <div className="max-h-72 overflow-y-auto">
                        {recentFiles.slice(0, 15).map((entry) => {
                          const name = entry.path.split(/[/\\]/).pop() || entry.path;
                          const dir = entry.path.includes('/')
                            ? entry.path.slice(0, entry.path.lastIndexOf('/'))
                            : '';
                          return (
                            <button
                              key={entry.path}
                              type="button"
                              onClick={() => handleAction(() => onOpenRecent(entry.path))}
                              title={entry.path}
                              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors text-left"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                {isExcalidrawFile(name) ? (
                                  <PenTool className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                                ) : isMermaidFile(name) ? (
                                  <Workflow className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                                ) : (
                                  <FileText className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                                )}
                                <span className="truncate">{name}</span>
                                {entry.pinned && (
                                  <Pin className="w-3 h-3 text-amber-400 shrink-0" />
                                )}
                              </span>
                              {dir && (
                                <span className="text-[10px] text-zinc-500 font-mono truncate max-w-[110px] shrink-0">
                                  {dir}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="px-3 py-2 text-[11px] text-zinc-500">
                        No recent files in this workspace
                      </div>
                    )}

                    {onReopenClosedTab && (
                      <>
                        <div className="my-1 border-t border-zinc-800" />
                        <button
                          type="button"
                          disabled={!canReopenClosedTab}
                          onClick={() => handleAction(onReopenClosedTab)}
                          className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                        >
                          <span className="flex items-center gap-2">
                            <RotateCcw className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Reopen Closed Tab</span>
                          </span>
                          <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+Shift+T</kbd>
                        </button>
                      </>
                    )}

                    {onClearRecent && (
                      <>
                        <div className="my-1 border-t border-zinc-800" />
                        <button
                          type="button"
                          disabled={!hasUnpinnedRecent}
                          onClick={() => handleAction(onClearRecent)}
                          className="w-full px-3 py-1.5 flex items-center gap-2 text-zinc-300 hover:text-red-400 hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Clear Recent Files</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {(onNewMermaidDiagram || onNewExcalidrawDrawing) && (
              <>
                <div className="my-1 border-t border-zinc-800" />

                {onNewMermaidDiagram && (
                  <button
                    onClick={() => handleAction(onNewMermaidDiagram)}
                    className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Workflow className="w-3.5 h-3.5 text-purple-400" />
                      <span>New Mermaid Diagram</span>
                    </span>
                    <span className="text-[10px] text-zinc-500 font-mono">.mmd</span>
                  </button>
                )}

                {onNewExcalidrawDrawing && (
                  <button
                    onClick={() => handleAction(onNewExcalidrawDrawing)}
                    className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <PenTool className="w-3.5 h-3.5 text-indigo-400" />
                      <span>New Excalidraw Drawing</span>
                    </span>
                    <span className="text-[10px] text-zinc-500 font-mono">.excalidraw</span>
                  </button>
                )}
              </>
            )}

            <div className="my-1 border-t border-zinc-800" />

            <button
              onClick={() => handleAction(onSave)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Save className="w-3.5 h-3.5 text-emerald-400" />
                <span>Save</span>
              </span>
              <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+S</kbd>
            </button>

            <button
              onClick={() => handleAction(onSaveAs)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Save className="w-3.5 h-3.5 text-emerald-500" />
                <span>Save As...</span>
              </span>
              <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+Shift+S</kbd>
            </button>

            {hasActiveTab && (
              <>
                <div className="my-1 border-t border-zinc-800" />

                {onReloadFile && (
                  <button
                    onClick={() => handleAction(onReloadFile)}
                    className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                      <span>Reload from Disk</span>
                    </span>
                    <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+Shift+R</kbd>
                  </button>
                )}

                <button
                  onClick={() => handleAction(onPrint)}
                  className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Printer className="w-3.5 h-3.5 text-sky-400" />
                    <span>Print / Save as PDF...</span>
                  </span>
                  <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+P</kbd>
                </button>

                <div className="my-1 border-t border-zinc-800" />

                <button
                  onClick={() => handleAction(onCopyFileName)}
                  className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <File className="w-3.5 h-3.5 text-blue-400" />
                    <span>Copy File Name</span>
                  </span>
                  <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+Alt+N</kbd>
                </button>

                <button
                  onClick={() => handleAction(onCopyRelativePath)}
                  className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Folder className="w-3.5 h-3.5 text-amber-400" />
                    <span>Copy Relative Path</span>
                  </span>
                  <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+Alt+Shift+C</kbd>
                </button>

                <button
                  onClick={() => handleAction(onCopyFullPath)}
                  className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Copy className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copy Full Path</span>
                  </span>
                  <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+Alt+C</kbd>
                </button>

                {(onRevealInExplorer || onRevealInFileManager || onTogglePinNote || onBookmarkNote) && (
                  <>
                    <div className="my-1 border-t border-zinc-800" />
                    {onTogglePinNote && (
                      <button
                        type="button"
                        disabled={!canPinOrBookmark}
                        onClick={() => handleAction(onTogglePinNote)}
                        className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                      >
                        <span className="flex items-center gap-2 whitespace-nowrap">
                          <Pin className="w-3.5 h-3.5 text-amber-400" />
                          <span>{isActiveTabPinned ? 'Unpin Note' : 'Pin Note'}</span>
                        </span>
                        <kbd className="text-[10px] text-zinc-500 font-mono whitespace-nowrap ml-3">Shift+Alt+P</kbd>
                      </button>
                    )}
                    {onBookmarkNote && (
                      <button
                        type="button"
                        disabled={!canPinOrBookmark}
                        onClick={() => handleAction(onBookmarkNote)}
                        className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                      >
                        <span className="flex items-center gap-2 whitespace-nowrap">
                          <Bookmark className="w-3.5 h-3.5 text-blue-400" />
                          <span>{isActiveTabBookmarked ? 'Edit Bookmarks...' : 'Bookmark to Group...'}</span>
                        </span>
                        <kbd className="text-[10px] text-zinc-500 font-mono whitespace-nowrap ml-3">Shift+Alt+B</kbd>
                      </button>
                    )}
                    {onRevealInExplorer && (
                      <button
                        type="button"
                        disabled={!canRevealInExplorer}
                        onClick={() => handleAction(onRevealInExplorer)}
                        className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                      >
                        <span className="flex items-center gap-2 whitespace-nowrap">
                          <FolderSearch className="w-3.5 h-3.5 text-blue-400" />
                          <span>Reveal in Explorer</span>
                        </span>
                        <kbd className="text-[10px] text-zinc-500 font-mono whitespace-nowrap ml-3">Shift+Alt+E</kbd>
                      </button>
                    )}
                    {onRevealInFileManager && (
                      <button
                        type="button"
                        disabled={!canRevealInFileManager}
                        onClick={() => handleAction(onRevealInFileManager)}
                        className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                      >
                        <span className="flex items-center gap-2 whitespace-nowrap">
                          <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                          <span>Reveal in File Manager</span>
                        </span>
                        <kbd className="text-[10px] text-zinc-500 font-mono whitespace-nowrap ml-3">Shift+Alt+R</kbd>
                      </button>
                    )}
                  </>
                )}

                {onCloseTab && (
                  <>
                    <div className="my-1 border-t border-zinc-800" />
                    <button
                      onClick={() => handleAction(onCloseTab)}
                      className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <X className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Close Tab</span>
                      </span>
                      <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+W</kbd>
                    </button>
                  </>
                )}
              </>
            )}

            <div className="my-1 border-t border-zinc-800" />

            <button
              onClick={() => handleAction(onOpenWorkspace)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <span className="flex items-center gap-2">
                <FolderTree className="w-3.5 h-3.5 text-amber-400" />
                <span>Open Directory / Workspace...</span>
              </span>
              <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+Shift+O</kbd>
            </button>

            <div className="my-1 border-t border-zinc-800" />

            <button
              onClick={() => handleAction(onExit)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-red-400 hover:bg-zinc-800 transition-colors"
            >
              <span className="flex items-center gap-2">
                <LogOut className="w-3.5 h-3.5" />
                <span>Exit</span>
              </span>
              <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+Q</kbd>
            </button>
          </div>
        )}
      </div>

      {/* Settings Menu */}
      <div className="relative">
        <button
          onClick={() => handleAction(onOpenSettings)}
          className={`px-2 py-1 rounded transition-colors ${
            openMenu === 'settings'
              ? 'bg-zinc-800 text-white'
              : 'text-zinc-300 hover:text-white hover:bg-zinc-800/60'
          }`}
        >
          Settings
        </button>
      </div>

      {/* Help Menu */}
      <div className="relative">
        <button
          onClick={() => setOpenMenu(openMenu === 'help' ? null : 'help')}
          className={`px-2 py-1 rounded transition-colors ${
            openMenu === 'help'
              ? 'bg-zinc-800 text-white'
              : 'text-zinc-300 hover:text-white hover:bg-zinc-800/60'
          }`}
        >
          Help
        </button>

        {openMenu === 'help' && (
          <div className="absolute left-0 top-full mt-1 w-64 bg-zinc-900 border border-zinc-700/80 rounded-md shadow-2xl py-1 z-50 animate-in fade-in zoom-in-95 duration-100">
            <button
              onClick={() => handleAction(onOpenUserGuide)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <span className="flex items-center gap-2">
                <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
                <span>How to Use / User Guide</span>
              </span>
            </button>

            <button
              onClick={() => handleAction(onOpenKeyboardShortcuts)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Keyboard className="w-3.5 h-3.5 text-amber-400" />
                <span>Keyboard Shortcuts</span>
              </span>
              <kbd className="text-[10px] text-zinc-500 font-mono">F1</kbd>
            </button>

            <div className="my-1 border-t border-zinc-800" />

            <button
              onClick={() => handleAction(onOpenAbout)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Info className="w-3.5 h-3.5 text-blue-400" />
                <span>About</span>
              </span>
            </button>

            <button
              onClick={() => handleAction(onOpenVersionHistory)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <span className="flex items-center gap-2">
                <History className="w-3.5 h-3.5 text-purple-400" />
                <span>Version History</span>
              </span>
              <span className="text-[10px] text-zinc-500 font-mono">v0.19.0</span>
            </button>

            <button
              onClick={() => handleAction(onCheckForUpdates)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Download className="w-3.5 h-3.5 text-sky-400" />
                <span>Check for Updates...</span>
              </span>
            </button>

            <div className="my-1 border-t border-zinc-800" />

            <button
              onClick={() => handleAction(onOpenGitHubIssues)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <span className="flex items-center gap-2">
                <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
                <span>GitHub Issues</span>
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
