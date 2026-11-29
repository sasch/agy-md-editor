import React, { useState, useEffect, useCallback } from 'react';
import { FileNode, TabItem, GitStatus, ServerInfo } from './types/workspace';
import {
  fetchWorkspaceTree,
  readFile,
  saveFile,
  createFile,
  renameFile,
  deleteFile,
  fetchGitStatus,
  fetchServerInfo,
  setAuthToken,
  syncOfflineChanges,
} from './utils/api';
import { TabBar } from './components/Tabs/TabBar';
import { FileTree } from './components/Sidebar/FileTree';
import { WysiwygEditor } from './components/Editor/WysiwygEditor';
import { QuickOpenModal } from './components/Search/QuickOpenModal';
import { GlobalSearchPanel } from './components/Search/GlobalSearchPanel';
import { GitSidebar } from './components/Git/GitSidebar';
import { AgentDrawer } from './components/Agent/AgentDrawer';
import { QRCodeModal } from './components/Pairing/QRCodeModal';
import { WorkspaceModal } from './components/Sidebar/WorkspaceModal';
import {
  Folder,
  FolderOpen,
  ChevronDown,
  Search,
  GitBranch,
  Sparkles,
  Smartphone,
  Plus,
  FileText,
  WifiOff,
} from 'lucide-react';

export function App() {
  const [tree, setTree] = useState<FileNode | null>(null);
  const [tabs, setTabs] = useState<TabItem[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [activeSidebar, setActiveSidebar] = useState<'explorer' | 'search' | 'git' | null>('explorer');
  const [isQuickOpen, setIsQuickOpen] = useState(false);
  const [isWorkspaceModal, setIsWorkspaceModal] = useState(false);
  const [isQRModal, setIsQRModal] = useState(false);
  const [isAgentDrawer, setIsAgentDrawer] = useState(false);
  const [agentSelectedText, setAgentSelectedText] = useState('');
  const [gitStatus, setGitStatus] = useState<GitStatus | null>(null);
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [autoSave, setAutoSave] = useState<boolean>(() => {
    const saved = localStorage.getItem('agy_autosave');
    return saved !== null ? saved === 'true' : true;
  });

  const toggleAutoSave = () => {
    setAutoSave((prev) => {
      const next = !prev;
      localStorage.setItem('agy_autosave', String(next));
      return next;
    });
  };

  // Check URL token for mobile pairing
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    if (token) {
      setAuthToken(token);
    }
  }, []);

  const [restoredWorkspace, setRestoredWorkspace] = useState<string | null>(null);

  // Initial load
  const loadWorkspace = useCallback(async () => {
    try {
      const root = await fetchWorkspaceTree();
      setTree(root);
      const info = await fetchServerInfo();
      setServerInfo(info);
      const git = await fetchGitStatus();
      setGitStatus(git);
    } catch (err) {
      console.error('Failed to load workspace data', err);
    }
  }, []);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  // Restore open tabs from localStorage when workspace is loaded or switched
  useEffect(() => {
    if (!serverInfo?.workspace || restoredWorkspace === serverInfo.workspace) return;
    setRestoredWorkspace(serverInfo.workspace);

    const storageKey = `agy_open_tabs_${serverInfo.workspace}`;
    const saved = localStorage.getItem(storageKey);
    if (!saved) return;

    try {
      const parsed = JSON.parse(saved);
      const paths: string[] = Array.isArray(parsed.openPaths) ? parsed.openPaths : [];
      const activePath: string | null = parsed.activePath || null;

      if (paths.length > 0) {
        Promise.allSettled(
          paths.map(async (p) => {
            const content = await readFile(p);
            const name = p.split('/').pop() || p;
            const tab: TabItem = {
              id: p,
              path: p,
              name,
              content,
              originalContent: content,
              isDirty: false,
            };
            return tab;
          })
        ).then((results) => {
          const loadedTabs: TabItem[] = [];
          for (const res of results) {
            if (res.status === 'fulfilled' && res.value) {
              loadedTabs.push(res.value);
            }
          }
          if (loadedTabs.length > 0) {
            setTabs(loadedTabs);
            if (activePath && loadedTabs.some((t) => t.path === activePath)) {
              setActiveTabId(activePath);
            } else {
              setActiveTabId(loadedTabs[0].id);
            }
          }
        });
      }
    } catch (e) {
      console.warn('Failed to restore open tabs from localStorage', e);
    }
  }, [serverInfo?.workspace, restoredWorkspace]);

  // Persist open tabs to localStorage whenever tabs or active tab change
  useEffect(() => {
    if (!serverInfo?.workspace || restoredWorkspace !== serverInfo.workspace) return;
    const paths = tabs.filter((t) => !t.id.startsWith('untitled-')).map((t) => t.path);
    const active =
      activeTabId && !activeTabId.startsWith('untitled-')
        ? activeTabId
        : paths.length > 0
        ? paths[0]
        : null;

    const storageKey = `agy_open_tabs_${serverInfo.workspace}`;
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        openPaths: paths,
        activePath: active,
      })
    );
  }, [tabs, activeTabId, serverInfo?.workspace, restoredWorkspace]);

  // Online / Offline listener with auto-sync
  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      const count = await syncOfflineChanges();
      if (count > 0) {
        loadWorkspace();
      }
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [loadWorkspace]);

  // WebSocket for real-time live sync with Go daemon & Claude CLI
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    let ws: WebSocket | null = null;
    let reconnectTimeout: any = null;

    function connect() {
      ws = new WebSocket(wsUrl);

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'file_changed') {
            // Live-sync file if open in tab
            const changedPath = msg.path;
            setTabs((prevTabs) =>
              prevTabs.map((t) => {
                if (t.path === changedPath && !t.isDirty) {
                  // Reload updated content from disk
                  readFile(changedPath).then((content) => {
                    setTabs((currentTabs) =>
                      currentTabs.map((ct) =>
                        ct.path === changedPath && !ct.isDirty
                          ? { ...ct, content, originalContent: content }
                          : ct
                      )
                    );
                  });
                }
                return t;
              })
            );
          } else if (msg.type === 'tree_changed') {
            fetchWorkspaceTree().then(setTree).catch(console.error);
            fetchGitStatus().then(setGitStatus).catch(console.error);
          }
        } catch (e) {
          console.error('WS parse error', e);
        }
      };

      ws.onclose = () => {
        reconnectTimeout = setTimeout(connect, 3000);
      };
    }

    connect();

    return () => {
      if (ws) ws.close();
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
    };
  }, []);

  // Open a file into a tab
  const handleOpenFile = async (filePath: string, line?: number) => {
    // Check if already open
    const existing = tabs.find((t) => t.path === filePath);
    if (existing) {
      setActiveTabId(existing.id);
      return;
    }

    try {
      const content = await readFile(filePath);
      const name = filePath.split('/').pop() || filePath;
      const newTab: TabItem = {
        id: filePath,
        path: filePath,
        name,
        content,
        originalContent: content,
        isDirty: false,
        cursorLine: line,
      };
      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(filePath);
    } catch (err) {
      alert(`Could not open file ${filePath}`);
    }
  };

  // Create new untitled note tab
  const handleNewTab = () => {
    const id = `untitled-${Date.now()}.md`;
    const newTab: TabItem = {
      id,
      path: id,
      name: 'Untitled.md',
      content: '# Untitled Note\n\nStart typing here...\n',
      originalContent: '',
      isDirty: true,
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(id);
  };

  // Save active file or specified tab
  const handleSaveFile = useCallback(
    async (tabId?: string, customContent?: string) => {
      const targetId = tabId || activeTabId;
      if (!targetId) return;
      const tab = tabs.find((t) => t.id === targetId);
      if (!tab) return;

      const contentToSave = customContent !== undefined ? customContent : tab.content;

      try {
        await saveFile(tab.path, contentToSave);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === targetId
              ? { ...t, content: contentToSave, originalContent: contentToSave, isDirty: false }
              : t
          )
        );
        loadWorkspace();
      } catch (err) {
        console.error(`Failed to save file: ${err}`);
      }
    },
    [activeTabId, tabs, loadWorkspace]
  );

  // Select tab (with auto-save on previous tab if dirty)
  const handleSelectTab = (id: string) => {
    if (activeTabId && activeTabId !== id) {
      const currentTab = tabs.find((t) => t.id === activeTabId);
      if (currentTab?.isDirty && autoSave) {
        handleSaveFile(activeTabId, currentTab.content);
      }
    }
    setActiveTabId(id);
  };

  // Close tab
  const handleCloseTab = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const tabToClose = tabs.find((t) => t.id === id);
    if (tabToClose?.isDirty) {
      if (autoSave) {
        handleSaveFile(tabToClose.id, tabToClose.content);
      } else if (!confirm(`Save changes to ${tabToClose.name} before closing?`)) {
        // user clicked cancel, discard changes
      } else {
        handleSaveFile(tabToClose.id, tabToClose.content);
      }
    }

    const nextTabs = tabs.filter((t) => t.id !== id);
    setTabs(nextTabs);
    if (activeTabId === id) {
      setActiveTabId(nextTabs.length > 0 ? nextTabs[nextTabs.length - 1].id : null);
    }
  };

  // Content change
  const handleContentChange = (newContent: string) => {
    if (!activeTabId) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTabId
          ? {
              ...t,
              content: newContent,
              isDirty: newContent !== t.originalContent,
            }
          : t
      )
    );
  };

  // Create file in workspace
  const handleCreateFile = async (parentPath: string, isDir: boolean) => {
    const name = prompt(isDir ? 'Enter folder name:' : 'Enter file name (e.g. note.md):');
    if (!name) return;
    const fullPath = parentPath ? `${parentPath}/${name}` : name;
    try {
      await createFile(fullPath, isDir);
      await loadWorkspace();
      if (!isDir) {
        handleOpenFile(fullPath);
      }
    } catch (err) {
      alert(`Error creating: ${err}`);
    }
  };

  // Rename file
  const handleRenameFile = async (oldPath: string) => {
    const currentName = oldPath.split('/').pop() || oldPath;
    const newName = prompt('Enter new name:', currentName);
    if (!newName || newName === currentName) return;

    const parts = oldPath.split('/');
    parts.pop();
    const newPath = parts.length > 0 ? `${parts.join('/')}/${newName}` : newName;

    try {
      await renameFile(oldPath, newPath);
      await loadWorkspace();
      setTabs((prev) =>
        prev.map((t) =>
          t.path === oldPath
            ? { ...t, id: newPath, path: newPath, name: newName }
            : t
        )
      );
      if (activeTabId === oldPath) setActiveTabId(newPath);
    } catch (err) {
      alert(`Error renaming: ${err}`);
    }
  };

  // Delete file
  const handleDeleteFile = async (path: string) => {
    if (!confirm(`Are you sure you want to delete ${path}?`)) return;
    try {
      await deleteFile(path);
      await loadWorkspace();
      handleCloseTab(path);
    } catch (err) {
      alert(`Error deleting: ${err}`);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'p') {
        e.preventDefault();
        setIsQuickOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setActiveSidebar((prev) => (prev === 'search' ? null : 'search'));
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'o') {
        e.preventDefault();
        setIsWorkspaceModal(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
        e.preventDefault();
        handleNewTab();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'w') {
        e.preventDefault();
        if (activeTabId) handleCloseTab(activeTabId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTabId, tabs]);

  const activeTab = tabs.find((t) => t.id === activeTabId);

  return (
    <div className="flex flex-col h-full bg-workspace-bg text-workspace-text select-none">
      {/* Top Application Bar */}
      <header className="h-10 bg-workspace-bg border-b border-workspace-border flex items-center justify-between px-3 shrink-0">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-xs tracking-wider text-workspace-text">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
            <span>AGY MD EDITOR</span>
          </div>
          <span className="text-zinc-600">/</span>
          <button
            onClick={() => setIsWorkspaceModal(true)}
            title="Switch Workspace Folder (Ctrl+O)"
            className="group flex items-center gap-1.5 px-2 py-1 rounded hover:bg-workspace-surface text-xs text-zinc-300 font-mono truncate max-w-sm border border-transparent hover:border-zinc-700 transition-colors cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span className="truncate">
              {serverInfo?.workspace
                ? serverInfo.workspace.split('/').pop() || serverInfo.workspace
                : 'Workspace'}
            </span>
            <ChevronDown className="w-3 h-3 text-zinc-500 group-hover:text-zinc-300 shrink-0" />
          </button>
        </div>

        {/* Global Quick Actions */}
        <div className="flex items-center gap-1.5">
          {!isOnline && (
            <div
              title="You are in offline mode. Changes are saved locally on your device and will auto-sync when reconnected to your workspace."
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 text-amber-400 text-xs font-medium"
            >
              <WifiOff className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Offline</span>
            </div>
          )}

          <button
            onClick={toggleAutoSave}
            title={autoSave ? 'Auto-Save is ON (saves automatically when tab loses focus)' : 'Auto-Save is OFF'}
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium border transition-colors ${
              autoSave
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'
                : 'bg-zinc-800/60 text-zinc-400 border-zinc-700 hover:text-zinc-200'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${autoSave ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
            <span className="hidden sm:inline">Auto-Save:</span>
            <span>{autoSave ? 'ON' : 'OFF'}</span>
          </button>

          <button
            onClick={() => setIsQuickOpen(true)}
            title="Quick Open (Ctrl+P)"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-workspace-surface hover:bg-workspace-border text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Find File</span>
            <kbd className="hidden md:inline px-1 py-0.2 rounded bg-zinc-800 text-[10px] text-zinc-400 border border-zinc-700">
              Ctrl+P
            </kbd>
          </button>

          <button
            onClick={() => setIsQRModal(true)}
            title="Pair Android Device"
            className="flex items-center gap-1 px-2 py-1 rounded bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30 text-xs transition-colors"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Mobile</span>
          </button>
        </div>
      </header>

      {/* Main Workspace Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Activity Icon Bar */}
        <nav className="w-12 bg-workspace-bg border-r border-workspace-border flex flex-col items-center py-2 gap-3 shrink-0">
          <button
            onClick={() => setActiveSidebar(activeSidebar === 'explorer' ? null : 'explorer')}
            title="File Explorer"
            className={`p-2 rounded-lg transition-colors ${
              activeSidebar === 'explorer'
                ? 'bg-workspace-surface text-blue-400'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-workspace-surface'
            }`}
          >
            <Folder className="w-5 h-5" />
          </button>

          <button
            onClick={() => setActiveSidebar(activeSidebar === 'search' ? null : 'search')}
            title="Search in Files (Ctrl+Shift+F)"
            className={`p-2 rounded-lg transition-colors ${
              activeSidebar === 'search'
                ? 'bg-workspace-surface text-blue-400'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-workspace-surface'
            }`}
          >
            <Search className="w-5 h-5" />
          </button>

          <button
            onClick={() => setActiveSidebar(activeSidebar === 'git' ? null : 'git')}
            title="Git Source Control"
            className={`p-2 rounded-lg transition-colors relative ${
              activeSidebar === 'git'
                ? 'bg-workspace-surface text-orange-400'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-workspace-surface'
            }`}
          >
            <GitBranch className="w-5 h-5" />
            {gitStatus && !gitStatus.clean && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-orange-500" />
            )}
          </button>

          <div className="mt-auto">
            <button
              onClick={() => setIsAgentDrawer(!isAgentDrawer)}
              title="Toggle Claude / Antigravity Agent Drawer"
              className={`p-2 rounded-lg transition-colors ${
                isAgentDrawer
                  ? 'bg-purple-600/30 text-purple-300'
                  : 'text-zinc-400 hover:text-purple-300 hover:bg-workspace-surface'
              }`}
            >
              <Sparkles className="w-5 h-5" />
            </button>
          </div>
        </nav>

        {/* Dynamic Sidebar Panel */}
        {activeSidebar === 'explorer' && (
          <div className="w-64 h-full shrink-0">
            <FileTree
              root={tree}
              activeFilePath={activeTab?.path}
              onOpenFile={handleOpenFile}
              onCreateFile={handleCreateFile}
              onRenameFile={handleRenameFile}
              onDeleteFile={handleDeleteFile}
              onRefresh={loadWorkspace}
            />
          </div>
        )}

        {activeSidebar === 'search' && (
          <GlobalSearchPanel
            onOpenFile={handleOpenFile}
            onClose={() => setActiveSidebar(null)}
          />
        )}

        {activeSidebar === 'git' && (
          <GitSidebar
            status={gitStatus}
            onRefresh={loadWorkspace}
            onClose={() => setActiveSidebar(null)}
          />
        )}

        {/* Center Editor Container */}
        <div className="flex-1 flex flex-col min-w-0 bg-workspace-bg">
          {/* Tab Bar */}
          <TabBar
            tabs={tabs}
            activeTabId={activeTabId}
            onSelectTab={handleSelectTab}
            onCloseTab={handleCloseTab}
            onNewTab={handleNewTab}
          />

          {/* Active Tab View */}
          {activeTab ? (
            <div className="flex-1 min-h-0">
              <WysiwygEditor
                key={activeTab.id}
                content={activeTab.content}
                filePath={activeTab.path}
                isDirty={activeTab.isDirty}
                workspaceTree={tree}
                autoSave={autoSave}
                onOpenFile={handleOpenFile}
                onContentChange={handleContentChange}
                onSave={(customContent) => handleSaveFile(activeTab.id, customContent)}
                onOpenAgent={(sel) => {
                  setAgentSelectedText(sel || '');
                  setIsAgentDrawer(true);
                }}
              />
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-zinc-500 select-none">
              <FileText className="w-12 h-12 stroke-[1.2] text-zinc-600 mb-3" />
              <h2 className="text-sm font-medium text-zinc-300 mb-1">
                No Document Open
              </h2>
              <p className="text-xs text-zinc-500 max-w-xs mb-4">
                Open a markdown file from the explorer, search with{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-zinc-300">
                  Ctrl+P
                </kbd>
                , or create a new note.
              </p>
              <button
                onClick={handleNewTab}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-500 transition-colors shadow-lg shadow-blue-900/20"
              >
                <Plus className="w-4 h-4" />
                <span>New Markdown Note</span>
              </button>
            </div>
          )}
        </div>

        {/* Right Agent Drawer */}
        <AgentDrawer
          isOpen={isAgentDrawer}
          onClose={() => setIsAgentDrawer(false)}
          activeFilePath={activeTab?.path}
          selectedText={agentSelectedText}
          onInsertText={(text) => {
            if (activeTab) {
              const updated = activeTab.content + '\n\n' + text;
              handleContentChange(updated);
            }
          }}
        />
      </div>

      {/* Modals */}
      <QuickOpenModal
        isOpen={isQuickOpen}
        onClose={() => setIsQuickOpen(false)}
        root={tree}
        onOpenFile={handleOpenFile}
      />

      <QRCodeModal
        isOpen={isQRModal}
        onClose={() => setIsQRModal(false)}
        serverInfo={serverInfo}
      />

      <WorkspaceModal
        isOpen={isWorkspaceModal}
        currentWorkspace={serverInfo?.workspace}
        onClose={() => setIsWorkspaceModal(false)}
        onSwitched={() => {
          setTabs([]);
          setActiveTabId(null);
          loadWorkspace();
        }}
      />
    </div>
  );
}

export default App;
