import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { FileNode, TabItem, TabViewState, GitStatus, WorkspaceInfo, StartupState } from './types/workspace';
import {
  fetchWorkspaceTree,
  fetchStartupState,
  readFile,
  saveFile,
  createFile,
  renameFile,
  deleteFile,
  fetchGitStatus,
  fetchWorkspaceInfo,
  onFileChanged,
  onTreeChanged,
  openFileDialog,
  saveFileDialog,
  saveFileAs,
  setWindowTitle,
  openURL,
  openWithDefaultApp,
  revealInFileManager,
  quitApp,
  checkForUpdate,
  switchWorkspace,
  UpdateInfo,
  fetchCalendarSources,
  saveCalendarSources,
  fetchCachedCalendarEvents,
  syncCalendars,
  ensureCalendarNote,
  fetchPeopleIndex,
  createPerson,
  updatePersonMetadata,
  fetchTasksIndex,
  toggleTask,
  updateTaskDueDate,
  fetchBookmarks,
  saveBookmarks,
} from './utils/api';
import { BookmarkGroup, BookmarksData } from './types/bookmarks';
import {
  addItemToBookmarkGroup,
  collectOpenableGroupNotePaths,
  createBookmarkGroup,
  createEmptyBookmarksData,
  deleteBookmarkGroup,
  getGroupsForPath,
  isPathBookmarked,
  isPathPinned,
  isWorkspaceBookmarkablePath,
  migrateLegacyRecentPins,
  moveBookmarkItemBetweenGroups,
  remapBookmarksForMove,
  removeBookmarksByPrefix,
  removeItemFromBookmarkGroup,
  reorderBookmarkGroupItems,
  reorderBookmarkGroups,
  reorderPinnedNotes,
  setItemGroupMemberships,
  syncRecentPinsWithBookmarks,
  togglePinnedNote,
  updateBookmarkGroup,
  updateBookmarkItemLabel,
  updatePinnedNoteLabel,
} from './utils/bookmarksUtils';
import { BookmarksSidebar } from './components/Bookmarks/BookmarksSidebar';
import { BookmarkItemModal } from './components/Bookmarks/BookmarkItemModal';
import { CalendarEvent, CalendarSource, FeedStatus } from './types/calendar';
import { PeopleIndex, Person, PersonInput } from './types/people';
import { TasksIndex } from './types/tasks';
import {
  buildPersonLinkMarkdown,
  normalizePeopleFolder,
  normalizeWorkspaceKey,
  remapPeopleFolderForMove,
  resolveWorkspacePeopleFolder,
} from './utils/peopleUtils';
import {
  computeTaskSummary,
  getLocalTodayDateString,
  remapExcludedFoldersForMove,
  resolveWorkspaceExcludedFolders,
} from './utils/tasksUtils';
import { PeopleSidebar } from './components/People/PeopleSidebar';
import { PersonFormModal } from './components/People/PersonFormModal';
import { PeopleGraphModal } from './components/People/PeopleGraphModal';
import { TasksSidebar } from './components/Tasks/TasksSidebar';
import {
  buildEventNotePath,
  formatLocalDateKey,
  renderEventSnippet,
  renderEventTemplate,
} from './utils/calendarTemplates';
import {
  NewNoteConfig,
  buildNewTabNoteMetadata,
  buildPredefinedNoteTarget,
  deduplicateGeneratedFilename,
  extractTitleFromNoteFilename,
  isStandardMarkdownFilename,
  remapNewNoteFolderPatternForMove,
  renderNewNoteTemplate,
  resolveNewNoteDateFormat,
  resolveWorkspaceNewNoteFolderConfig,
  validateNewNoteFolderPattern,
} from './utils/noteTemplates';
import { CalendarSidebar } from './components/Calendar/CalendarSidebar';
import { TabBar } from './components/Tabs/TabBar';
import { FileTree } from './components/Sidebar/FileTree';
import { WysiwygEditor } from './components/Editor/WysiwygEditor';
import { MermaidEditor } from './components/Editor/MermaidEditor';
import { ExcalidrawEditor } from './components/Editor/ExcalidrawEditor';
import {
  getFileKind,
  isDiagramFile,
  isMermaidFile,
  isExcalidrawFile,
  isObsidianExcalidrawFile,
  STARTER_MERMAID_TEMPLATE,
  createStarterExcalidrawJson,
  createStarterObsidianExcalidrawMd,
} from './utils/diagramFiles';
import {
  RecentFileEntry,
  isTrackableRecentPath,
  loadRecentFiles,
  saveRecentFiles,
  recordRecentFile,
  togglePinRecentFile,
  removeRecentFile,
  clearRecentFiles,
  remapRecentFilesForMove,
  removeRecentFilesByPrefix,
  pruneMissingRecentFiles,
} from './utils/recentFiles';
import { QuickOpenModal } from './components/Search/QuickOpenModal';
import { GlobalSearchPanel } from './components/Search/GlobalSearchPanel';
import { GitSidebar } from './components/Git/GitSidebar';
import { WorkspaceModal } from './components/Sidebar/WorkspaceModal';
import { MenuBar } from './components/Menu/MenuBar';
import { SettingsModal, EditorSettings, SettingsTab, loadSettings, saveSettings } from './components/Modals/SettingsModal';
import { AboutModal } from './components/Modals/AboutModal';
import { VersionHistoryModal } from './components/Modals/VersionHistoryModal';
import { UpdateModal } from './components/Modals/UpdateModal';
import { PrintPreviewModal } from './components/Modals/PrintPreviewModal';
import { KeyboardShortcutsModal } from './components/Modals/KeyboardShortcutsModal';
import { UserGuideModal } from './components/Modals/UserGuideModal';
import { WelcomeSetupModal, WorkspaceSetupResult } from './components/Modals/WelcomeSetupModal';
import { Toast, ToastVariant } from './components/Common/Toast';
import { FontSizeHud } from './components/Common/FontSizeHud';
import { ResizeHandle } from './components/Common/ResizeHandle';
import {
  DEFAULT_EDITOR_FONT_SIZE,
  WHEEL_ZOOM_RESET_MS,
  clampEditorFontSize,
  stepEditorFontSize,
  classifyFontSizeKeyEvent,
  normalizeWheelDeltaY,
  consumeWheelZoomDelta,
} from './utils/fontSize';
import {
  getRevealCapabilities,
  isPathInTree,
  isUntitledPath,
} from './utils/fileTreeUtils';
import {
  Folder,
  FolderOpen,
  ChevronDown,
  Search,
  GitBranch,
  Plus,
  FileText,
  ArrowUpCircle,
  ListTree,
  CalendarDays,
  Users,
  CheckSquare,
  RefreshCw,
  AlertTriangle,
  Bookmark,
  Pin,
} from 'lucide-react';

export function App() {
  const [tree, setTree] = useState<FileNode | null>(null);
  const [tabs, setTabs] = useState<TabItem[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const tabViewStatesRef = useRef<Record<string, TabViewState>>({});
  const tabsRef = useRef<TabItem[]>([]);
  tabsRef.current = tabs;
  const openTabIdsRef = useRef<Set<string>>(new Set());
  openTabIdsRef.current = new Set(tabs.map((t) => t.id));
  const defaultWorkspaceAppliedRef = useRef(false);
  const [activeSidebar, setActiveSidebar] = useState<'explorer' | 'bookmarks' | 'search' | 'git' | 'calendar' | 'people' | 'tasks' | null>('explorer');
  const [revealRequest, setRevealRequest] = useState<{ path: string; nonce: number; expandTarget?: boolean } | null>(null);
  const revealSeqRef = useRef(0);
  const [bookmarks, setBookmarks] = useState<BookmarksData>(() => createEmptyBookmarksData());
  const bookmarksRef = useRef<BookmarksData>(bookmarks);
  bookmarksRef.current = bookmarks;
  const [bookmarksLoadedWorkspace, setBookmarksLoadedWorkspace] = useState<string | null>(null);
  const lastBookmarksSaveAtRef = useRef(0);
  const [bookmarkModalTarget, setBookmarkModalTarget] = useState<{ path: string; isDir: boolean } | null>(null);
  const [isQuickOpen, setIsQuickOpen] = useState(false);
  const [isWorkspaceModal, setIsWorkspaceModal] = useState(false);
  const [isWelcomeSetupModal, setIsWelcomeSetupModal] = useState(false);
  const [startupState, setStartupState] = useState<StartupState | null>(null);
  const startupInitializedRef = useRef(false);
  const [isSettingsModal, setIsSettingsModal] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('general');
  const [calendarSources, setCalendarSources] = useState<CalendarSource[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [calendarStatuses, setCalendarStatuses] = useState<FeedStatus[]>([]);
  const [isCalendarSyncing, setIsCalendarSyncing] = useState(false);
  const [calendarLastSyncedAt, setCalendarLastSyncedAt] = useState('');
  const calendarWindowRef = useRef<{ start: string; end: string }>((() => {
    const now = new Date();
    return {
      start: formatLocalDateKey(new Date(now.getFullYear(), now.getMonth() - 3, 1)),
      end: formatLocalDateKey(new Date(now.getFullYear(), now.getMonth() + 7, 0)),
    };
  })());
  const calendarSyncInFlightRef = useRef(false);
  const [isAboutModal, setIsAboutModal] = useState(false);
  const [isVersionHistoryModal, setIsVersionHistoryModal] = useState(false);
  const [isShortcutsModal, setIsShortcutsModal] = useState(false);
  const [isUserGuideModal, setIsUserGuideModal] = useState(false);
  const [isUpdateModal, setIsUpdateModal] = useState(false);
  const [isPrintModal, setIsPrintModal] = useState(false);
  const [activeTabIsRawMode, setActiveTabIsRawMode] = useState(false);
  const [peopleIndex, setPeopleIndex] = useState<PeopleIndex | null>(null);
  const [isPeopleLoading, setIsPeopleLoading] = useState(false);
  const [peopleRefreshNonce, setPeopleRefreshNonce] = useState(0);
  const [selectedPersonPath, setSelectedPersonPath] = useState<string | null>(null);
  const [isPeopleGraphOpen, setIsPeopleGraphOpen] = useState(false);
  const [graphFocusPersonPath, setGraphFocusPersonPath] = useState<string | null>(null);
  const [personFormState, setPersonFormState] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit';
    initialName?: string;
    person?: Person | null;
    onCreated?: (person: Person) => void;
  }>({ isOpen: false, mode: 'create' });
  const peopleRefreshTimerRef = useRef<number | null>(null);
  const [tasksIndex, setTasksIndex] = useState<TasksIndex | null>(null);
  const [isTasksLoading, setIsTasksLoading] = useState(false);
  const tasksRefreshTimerRef = useRef<number | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const startupUpdateCheckedRef = useRef(false);
  const [editorSettings, setEditorSettings] = useState<EditorSettings>(loadSettings);
  const editorSettingsRef = useRef(editorSettings);
  editorSettingsRef.current = editorSettings;
  const [fontSizeHud, setFontSizeHud] = useState<number | null>(null);
  const fontSizeHudTimerRef = useRef<number | null>(null);
  const wheelZoomAccumRef = useRef(0);
  const wheelZoomLastTsRef = useRef(0);
  const [gitStatus, setGitStatus] = useState<GitStatus | null>(null);
  const [workspaceInfo, setWorkspaceInfo] = useState<WorkspaceInfo | null>(null);
  const [toast, setToast] = useState<{ message: string; variant: ToastVariant } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const recentlySavedPathsRef = useRef<Map<string, number>>(new Map());
  const activeTabIdRef = useRef<string | null>(null);
  activeTabIdRef.current = activeTabId;
  const autoSave = editorSettings.autoSave;
  const [isOutlineOpen, setIsOutlineOpen] = useState<boolean>(() => {
    return localStorage.getItem('agy_outline_open') === 'true';
  });
  const [leftSidebarWidth, setLeftSidebarWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('agy_left_sidebar_width'));
    return Number.isFinite(saved) && saved >= 180 && saved <= 560 ? saved : 272;
  });
  const [outlineWidth, setOutlineWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('agy_outline_width'));
    return Number.isFinite(saved) && saved >= 180 && saved <= 520 ? saved : 256;
  });

  const handleResizeLeftSidebar = useCallback((deltaX: number) => {
    setLeftSidebarWidth((prev) => {
      const maxAllowed = Math.min(560, Math.max(240, window.innerWidth - 380));
      const next = Math.max(180, Math.min(maxAllowed, prev + deltaX));
      localStorage.setItem('agy_left_sidebar_width', String(next));
      return next;
    });
  }, []);

  const handleResetLeftSidebar = useCallback(() => {
    setLeftSidebarWidth(272);
    localStorage.setItem('agy_left_sidebar_width', '272');
  }, []);

  const handleResizeOutline = useCallback((deltaX: number) => {
    setOutlineWidth((prev) => {
      const maxAllowed = Math.min(520, Math.max(240, window.innerWidth - 380));
      const next = Math.max(180, Math.min(maxAllowed, prev + deltaX));
      localStorage.setItem('agy_outline_width', String(next));
      return next;
    });
  }, []);

  const handleResetOutline = useCallback(() => {
    setOutlineWidth(256);
    localStorage.setItem('agy_outline_width', '256');
  }, []);

  const setOutlineOpen = useCallback((next: boolean) => {
    setIsOutlineOpen(next);
    localStorage.setItem('agy_outline_open', String(next));
  }, []);

  const toggleOutline = useCallback(() => {
    setIsOutlineOpen((prev) => {
      const next = !prev;
      localStorage.setItem('agy_outline_open', String(next));
      return next;
    });
  }, []);

  const toggleAutoSave = useCallback(() => {
    setEditorSettings((prev) => {
      const next = { ...prev, autoSave: !prev.autoSave };
      saveSettings(next);
      return next;
    });
  }, []);

  const showFontSizeHud = useCallback((size: number) => {
    setFontSizeHud(size);
    if (fontSizeHudTimerRef.current !== null) {
      window.clearTimeout(fontSizeHudTimerRef.current);
    }
    fontSizeHudTimerRef.current = window.setTimeout(() => {
      setFontSizeHud(null);
      fontSizeHudTimerRef.current = null;
    }, 1200);
  }, []);

  useEffect(() => {
    return () => {
      if (fontSizeHudTimerRef.current !== null) {
        window.clearTimeout(fontSizeHudTimerRef.current);
      }
    };
  }, []);

  const applyFontSizeChange = useCallback(
    (updater: (current: number) => number) => {
      setEditorSettings((prev) => {
        const current = clampEditorFontSize(prev.fontSize);
        const nextSize = clampEditorFontSize(updater(current));
        showFontSizeHud(nextSize);
        if (nextSize === current) {
          return prev;
        }
        const next = { ...prev, fontSize: nextSize };
        editorSettingsRef.current = next;
        saveSettings(next);
        return next;
      });
    },
    [showFontSizeHud]
  );

  const toggleCalendarDatedNotes = useCallback(() => {
    setEditorSettings((prev) => {
      const next = { ...prev, calendarShowDatedNotes: !prev.calendarShowDatedNotes };
      saveSettings(next);
      return next;
    });
  }, []);

  const toggleCalendarTasks = useCallback(() => {
    setEditorSettings((prev) => {
      const next = { ...prev, calendarShowTasks: !prev.calendarShowTasks };
      saveSettings(next);
      return next;
    });
  }, []);

  const [restoredWorkspace, setRestoredWorkspace] = useState<string | null>(null);
  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>([]);
  const [closedTabs, setClosedTabs] = useState<string[]>([]);

  const touchRecentFile = useCallback((filePath: string) => {
    if (!isTrackableRecentPath(filePath)) return;
    setRecentFiles((prev) => recordRecentFile(prev, filePath));
  }, []);

  const peopleFolder = resolveWorkspacePeopleFolder(
    editorSettings.peopleFolder,
    editorSettings.peopleFoldersByWorkspace,
    workspaceInfo?.workspace
  ).folder;
  const peopleFolderRef = useRef(peopleFolder);
  peopleFolderRef.current = peopleFolder;

  const tasksExcludedFolders = resolveWorkspaceExcludedFolders(
    editorSettings.tasksExcludedFolders,
    editorSettings.tasksExcludedFoldersByWorkspace,
    workspaceInfo?.workspace
  ).folders;
  const tasksExcludedFoldersKey = tasksExcludedFolders.join('\n');
  const tasksExcludedFoldersRef = useRef(tasksExcludedFolders);
  tasksExcludedFoldersRef.current = tasksExcludedFolders;

  const refreshPeopleIndex = useCallback(async (folderOverride?: string) => {
    const folder = normalizePeopleFolder(folderOverride ?? peopleFolderRef.current);
    setIsPeopleLoading(true);
    try {
      const idx = await fetchPeopleIndex(folder);
      setPeopleIndex(idx);
      setPeopleRefreshNonce((n) => n + 1);
    } catch (err) {
      console.error('Failed to load people index:', err);
    } finally {
      setIsPeopleLoading(false);
    }
  }, []);

  const refreshTasksIndex = useCallback(
    async (folderOverride?: string, excludedOverride?: string[]) => {
      const folder = normalizePeopleFolder(folderOverride ?? peopleFolderRef.current);
      const excluded = excludedOverride ?? tasksExcludedFoldersRef.current;
      setIsTasksLoading(true);
      try {
        const idx = await fetchTasksIndex(folder, excluded);
        setTasksIndex(idx);
      } catch (err) {
        console.error('Failed to load tasks index:', err);
      } finally {
        setIsTasksLoading(false);
      }
    },
    []
  );

  const schedulePeopleRefresh = useCallback(() => {
    if (peopleRefreshTimerRef.current !== null) {
      window.clearTimeout(peopleRefreshTimerRef.current);
    }
    peopleRefreshTimerRef.current = window.setTimeout(() => {
      peopleRefreshTimerRef.current = null;
      void refreshPeopleIndex();
    }, 250);
  }, [refreshPeopleIndex]);

  const scheduleTasksRefresh = useCallback(() => {
    if (tasksRefreshTimerRef.current !== null) {
      window.clearTimeout(tasksRefreshTimerRef.current);
    }
    tasksRefreshTimerRef.current = window.setTimeout(() => {
      tasksRefreshTimerRef.current = null;
      void refreshTasksIndex();
    }, 250);
  }, [refreshTasksIndex]);

  useEffect(() => {
    return () => {
      if (peopleRefreshTimerRef.current !== null) {
        window.clearTimeout(peopleRefreshTimerRef.current);
      }
      if (tasksRefreshTimerRef.current !== null) {
        window.clearTimeout(tasksRefreshTimerRef.current);
      }
    };
  }, []);

  const reloadBookmarksFromDisk = useCallback(async () => {
    if (Date.now() - lastBookmarksSaveAtRef.current < 1500) return;
    try {
      const fresh = await fetchBookmarks();
      if (JSON.stringify(fresh) !== JSON.stringify(bookmarksRef.current)) {
        bookmarksRef.current = fresh;
        setBookmarks(fresh);
        setRecentFiles((prev) => syncRecentPinsWithBookmarks(prev, fresh));
      }
    } catch (err) {
      console.warn('Failed to reload bookmarks from disk:', err);
    }
  }, []);

  // Initial load
  const loadWorkspace = useCallback(async () => {
    try {
      const info = await fetchWorkspaceInfo();
      setWorkspaceInfo(info);
      if (!info.workspace) {
        setTree(null);
        setGitStatus(null);
        setPeopleIndex(null);
        setSelectedPersonPath(null);
        setTasksIndex(null);
        const emptyBm = createEmptyBookmarksData();
        bookmarksRef.current = emptyBm;
        setBookmarks(emptyBm);
        setBookmarksLoadedWorkspace(null);
        return;
      }
      const root = await fetchWorkspaceTree();
      setTree(root);
      const git = await fetchGitStatus();
      setGitStatus(git);
      void reloadBookmarksFromDisk();
      schedulePeopleRefresh();
      scheduleTasksRefresh();
    } catch (err) {
      console.error('Failed to load workspace data', err);
    }
  }, [reloadBookmarksFromDisk, schedulePeopleRefresh, scheduleTasksRefresh]);

  useEffect(() => {
    if (!workspaceInfo?.workspace) return;
    void refreshPeopleIndex(peopleFolder);
  }, [workspaceInfo?.workspace, peopleFolder, refreshPeopleIndex]);

  useEffect(() => {
    if (!workspaceInfo?.workspace) return;
    void refreshTasksIndex(peopleFolder, tasksExcludedFoldersRef.current);
  }, [workspaceInfo?.workspace, peopleFolder, tasksExcludedFoldersKey, refreshTasksIndex]);

  // Boot sequence: inspect startup state, honor configured Default Workspace,
  // or open the guided first-start setup modal when no workspace is loaded.
  useEffect(() => {
    if (startupInitializedRef.current) return;
    startupInitializedRef.current = true;

    (async () => {
      const state = await fetchStartupState();
      setStartupState(state);

      if (!state.hasWorkspace) {
        const configuredDefault = editorSettings.defaultWorkspace.trim();
        if (configuredDefault) {
          defaultWorkspaceAppliedRef.current = true;
          try {
            await switchWorkspace(configuredDefault);
            await loadWorkspace();
            const refreshed = await fetchStartupState();
            setStartupState(refreshed);
            return;
          } catch (err) {
            console.warn('Could not open configured default workspace:', err);
          }
        }
        await loadWorkspace();
        setIsWelcomeSetupModal(true);
        return;
      }

      await loadWorkspace();
    })();
  }, [editorSettings.defaultWorkspace, loadWorkspace]);

  // Apply configured Default Workspace Folder once on launch if a different workspace loaded
  useEffect(() => {
    if (defaultWorkspaceAppliedRef.current || !workspaceInfo?.workspace) return;
    defaultWorkspaceAppliedRef.current = true;
    const configured = editorSettings.defaultWorkspace.trim();
    if (!configured) return;
    const normCurrent = workspaceInfo.workspace.replace(/\\/g, '/').replace(/\/+$/, '');
    const normTarget = configured.replace(/\\/g, '/').replace(/\/+$/, '');
    if (normCurrent.toLowerCase() === normTarget.toLowerCase()) return;
    switchWorkspace(configured)
      .then(() => loadWorkspace())
      .catch((err) => {
        console.warn('Could not open configured default workspace:', err);
      });
  }, [workspaceInfo?.workspace, editorSettings.defaultWorkspace, loadWorkspace]);

  // Auto-refresh Git status on interval when enabled in Settings
  useEffect(() => {
    if (!editorSettings.gitAutoRefresh) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchGitStatus().then(setGitStatus).catch(console.error);
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [editorSettings.gitAutoRefresh]);

  // Calendar sync helpers: load cached immediately on startup, then live-sync in background
  const runCalendarSync = useCallback(async (forceLive = true) => {
    const { start, end } = calendarWindowRef.current;
    if (!forceLive) {
      try {
        const cached = await fetchCachedCalendarEvents(start, end);
        setCalendarEvents(cached.events);
        setCalendarStatuses(cached.statuses);
        const latestCached = cached.statuses
          .map((s) => s.lastSynced)
          .filter(Boolean)
          .sort()
          .pop();
        if (latestCached) setCalendarLastSyncedAt(latestCached);
      } catch (err) {
        console.warn('Failed to read cached calendars:', err);
      }
      return;
    }

    if (calendarSyncInFlightRef.current) return;
    calendarSyncInFlightRef.current = true;
    setIsCalendarSyncing(true);
    try {
      const synced = await syncCalendars(start, end);
      setCalendarEvents(synced.events);
      setCalendarStatuses(synced.statuses);
      if (synced.syncedAt) setCalendarLastSyncedAt(synced.syncedAt);
    } catch (err) {
      console.warn('Calendar sync failed:', err);
    } finally {
      calendarSyncInFlightRef.current = false;
      setIsCalendarSyncing(false);
    }
  }, []);

  // Load persisted calendar sources on startup, hydrate cache, then sync remote feeds
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const loaded = await fetchCalendarSources();
      if (cancelled) return;
      setCalendarSources(loaded);
      if (loaded.some((s) => s.enabled)) {
        await runCalendarSync(false);
        if (!cancelled) {
          void runCalendarSync(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [runCalendarSync]);

  // Periodic background calendar sync (respects Settings -> Calendar -> Auto-Sync Interval)
  useEffect(() => {
    const intervalMin = editorSettings.calendarSyncIntervalMin;
    if (!intervalMin || intervalMin <= 0) return;
    if (!calendarSources.some((s) => s.enabled)) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runCalendarSync(true);
      }
    }, intervalMin * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [editorSettings.calendarSyncIntervalMin, calendarSources, runCalendarSync]);

  const handleSaveCalendarSources = useCallback(
    async (nextSources: CalendarSource[]) => {
      await saveCalendarSources(nextSources);
      setCalendarSources(nextSources);
      if (nextSources.some((s) => s.enabled)) {
        await runCalendarSync(false);
        void runCalendarSync(true);
      } else {
        setCalendarEvents([]);
        setCalendarStatuses([]);
      }
    },
    [runCalendarSync]
  );

  const handleToggleCalendarSource = useCallback(
    async (sourceId: string) => {
      const next = calendarSources.map((s) =>
        s.id === sourceId ? { ...s, enabled: !s.enabled } : s
      );
      await saveCalendarSources(next);
      setCalendarSources(next);
      const toggled = next.find((s) => s.id === sourceId);
      if (toggled?.enabled) {
        await runCalendarSync(false);
        void runCalendarSync(true);
      }
    },
    [calendarSources, runCalendarSync]
  );

  const handleCalendarMonthChange = useCallback(
    (year: number, monthZeroBased: number) => {
      const monthStart = formatLocalDateKey(new Date(year, monthZeroBased, 1));
      const monthEnd = formatLocalDateKey(new Date(year, monthZeroBased + 1, 0));
      let expanded = false;
      if (monthStart < calendarWindowRef.current.start) {
        calendarWindowRef.current.start = formatLocalDateKey(new Date(year, monthZeroBased - 2, 1));
        expanded = true;
      }
      if (monthEnd > calendarWindowRef.current.end) {
        calendarWindowRef.current.end = formatLocalDateKey(new Date(year, monthZeroBased + 4, 0));
        expanded = true;
      }
      if (expanded && calendarSources.some((s) => s.enabled)) {
        void runCalendarSync(false);
      }
    },
    [calendarSources, runCalendarSync]
  );

  const openSettingsAt = useCallback((tab: SettingsTab = 'general') => {
    setSettingsInitialTab(tab);
    setIsSettingsModal(true);
  }, []);

  // Check for GitHub Releases updates
  const runUpdateCheck = useCallback(async (silent: boolean) => {
    setIsCheckingUpdate(true);
    setUpdateError(null);
    try {
      const info = await checkForUpdate();
      setUpdateInfo(info);
    } catch (err: any) {
      if (!silent) {
        setUpdateError(err?.message || String(err) || 'Could not reach GitHub Releases.');
      }
    } finally {
      setIsCheckingUpdate(false);
    }
  }, []);

  // Silent startup check (respects Settings -> General -> Check for Updates on Startup)
  useEffect(() => {
    if (startupUpdateCheckedRef.current) return;
    startupUpdateCheckedRef.current = true;
    if (editorSettings.checkUpdatesOnStartup) {
      runUpdateCheck(true);
    }
  }, [editorSettings.checkUpdatesOnStartup, runUpdateCheck]);

  const handleOpenUpdateModal = useCallback(() => {
    setIsUpdateModal(true);
    runUpdateCheck(false);
  }, [runUpdateCheck]);

  // Save all dirty non-untitled tabs before replacing the binary and restarting
  const handleSaveAllDirtyTabs = useCallback(async () => {
    const dirtyTabs = tabsRef.current.filter((t) => t.isDirty && !t.id.startsWith('untitled-'));
    for (const tab of dirtyTabs) {
      await saveFile(tab.path, tab.content);
    }
    if (dirtyTabs.length > 0) {
      const savedIds = new Set(dirtyTabs.map((t) => t.id));
      setTabs((prev) =>
        prev.map((t) =>
          savedIds.has(t.id) ? { ...t, originalContent: t.content, isDirty: false } : t
        )
      );
    }
  }, []);

  // Restore open tabs, recent files, and bookmarks when workspace is loaded or switched
  useEffect(() => {
    if (!workspaceInfo?.workspace || restoredWorkspace === workspaceInfo.workspace) return;
    const wsPath = workspaceInfo.workspace;
    setRestoredWorkspace(wsPath);
    const loadedRecent = loadRecentFiles(wsPath);
    setRecentFiles(loadedRecent);
    setClosedTabs([]);

    let cancelled = false;
    fetchBookmarks()
      .then((loadedBm) => {
        if (cancelled) return;
        bookmarksRef.current = loadedBm;
        setBookmarks(loadedBm);
        setRecentFiles((prev) => syncRecentPinsWithBookmarks(prev, loadedBm));
        setBookmarksLoadedWorkspace(wsPath);
      })
      .catch((err) => {
        console.warn('Failed to load .agy/bookmarks.json:', err);
        if (cancelled) return;
        setBookmarksLoadedWorkspace(wsPath);
      });

    const storageKey = `agy_open_tabs_${wsPath}`;
    const saved = localStorage.getItem(storageKey);
    if (!saved) {
      return () => {
        cancelled = true;
      };
    }

    try {
      const parsed = JSON.parse(saved);
      const paths: string[] = Array.isArray(parsed.openPaths) ? parsed.openPaths : [];
      const activePath: string | null = parsed.activePath || null;

      if (paths.length > 0) {
        Promise.allSettled(
          paths.map(async (p) => {
            const content = await readFile(p);
            const name = p.split(/[/\\]/).pop() || p;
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
          if (cancelled) return;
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

    return () => {
      cancelled = true;
    };
  }, [workspaceInfo?.workspace, restoredWorkspace]);

  // Persist open tabs to localStorage whenever tabs or active tab change
  useEffect(() => {
    if (!workspaceInfo?.workspace || restoredWorkspace !== workspaceInfo.workspace) return;
    const paths = tabs.filter((t) => !t.id.startsWith('untitled-')).map((t) => t.path);
    const active =
      activeTabId && !activeTabId.startsWith('untitled-')
        ? activeTabId
        : paths.length > 0
        ? paths[0]
        : null;

    const storageKey = `agy_open_tabs_${workspaceInfo.workspace}`;
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        openPaths: paths,
        activePath: active,
      })
    );
  }, [tabs, activeTabId, workspaceInfo?.workspace, restoredWorkspace]);

  // Persist per-workspace recent files whenever the list changes
  useEffect(() => {
    if (!workspaceInfo?.workspace || restoredWorkspace !== workspaceInfo.workspace) return;
    saveRecentFiles(workspaceInfo.workspace, recentFiles);
  }, [recentFiles, workspaceInfo?.workspace, restoredWorkspace]);

  // Prune workspace-relative recent files that no longer exist on disk
  useEffect(() => {
    if (!tree) return;
    setRecentFiles((prev) => pruneMissingRecentFiles(prev, tree));
  }, [tree]);

  // One-time migration of legacy pinned Recent entries into .agy/bookmarks.json
  useEffect(() => {
    const wsPath = workspaceInfo?.workspace;
    if (!wsPath || !tree || restoredWorkspace !== wsPath || bookmarksLoadedWorkspace !== wsPath) {
      return;
    }
    const migratedKey = `agy_bookmarks_migrated_${wsPath}`;
    if (localStorage.getItem(migratedKey) === 'true') {
      return;
    }
    const { data: migrated, migratedCount } = migrateLegacyRecentPins(
      bookmarksRef.current,
      recentFiles,
      tree
    );
    localStorage.setItem(migratedKey, 'true');
    if (migratedCount > 0) {
      bookmarksRef.current = migrated;
      setBookmarks(migrated);
      lastBookmarksSaveAtRef.current = Date.now();
      setRecentFiles((prev) => syncRecentPinsWithBookmarks(prev, migrated));
      void saveBookmarks(migrated).catch((err) => {
        console.warn('Failed to save migrated bookmarks:', err);
      });
    }
  }, [tree, workspaceInfo?.workspace, restoredWorkspace, bookmarksLoadedWorkspace, recentFiles]);

  // Reload .agy/bookmarks.json on window focus to pick up external cloud sync updates
  useEffect(() => {
    if (!workspaceInfo?.workspace) return;
    const onFocus = () => {
      void reloadBookmarksFromDisk();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [workspaceInfo?.workspace, reloadBookmarksFromDisk]);

  // Show temporary toast message
  const showToast = useCallback((msg: string, variant: ToastVariant = 'success', durationMs = 2500) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message: msg, variant });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  // Normalize paths for reliable cross-platform comparison (Windows backslashes/case vs POSIX slashes)
  const normalizePathKey = useCallback((p: string): string => {
    const clean = p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
    return /^[a-zA-Z]:\//.test(clean) ? clean.toLowerCase() : clean;
  }, []);

  const markPathRecentlySaved = useCallback(
    (p: string) => {
      recentlySavedPathsRef.current.set(normalizePathKey(p), Date.now());
    },
    [normalizePathKey]
  );

  // Sync an open tab from disk (automatic on external/AI edits, or manual via Reload button)
  const syncTabFromDisk = useCallback(
    async (
      targetPath: string,
      options: { force?: boolean; skipConfirm?: boolean; silentIfUnchanged?: boolean } = {}
    ): Promise<void> => {
      const { force = false, skipConfirm = false, silentIfUnchanged = true } = options;
      const needle = normalizePathKey(targetPath);
      const tab = tabsRef.current.find(
        (t) => !t.id.startsWith('untitled-') && normalizePathKey(t.path) === needle
      );
      if (!tab) return;

      if (!force) {
        const lastSavedAt = recentlySavedPathsRef.current.get(needle) || 0;
        if (Date.now() - lastSavedAt < 1000) {
          return;
        }
      }

      try {
        const diskContent = await readFile(tab.path);
        const latestTab = tabsRef.current.find((t) => t.id === tab.id);
        if (!latestTab) return;

        if (force) {
          if (latestTab.isDirty && !skipConfirm && diskContent !== latestTab.content) {
            if (
              !confirm(
                `Reload "${latestTab.name}" from disk? Your unsaved local changes will be replaced.`
              )
            ) {
              return;
            }
          }
          const unchanged = diskContent === latestTab.content && !latestTab.isDirty;
          setTabs((currentTabs) =>
            currentTabs.map((ct) =>
              ct.id === latestTab.id
                ? {
                    ...ct,
                    content: diskContent,
                    originalContent: diskContent,
                    isDirty: false,
                    hasExternalChange: false,
                  }
                : ct
            )
          );
          if (isDiagramFile(latestTab.path)) {
            window.dispatchEvent(
              new CustomEvent('agy:diagram-file-saved', { detail: { path: latestTab.path } })
            );
          }
          if (!unchanged || !silentIfUnchanged) {
            showToast(
              unchanged
                ? `"${latestTab.name}" is already up to date`
                : `Reloaded "${latestTab.name}" from disk`
            );
          }
          return;
        }

        // Automatic background check
        if (diskContent === latestTab.originalContent) {
          if (latestTab.hasExternalChange) {
            setTabs((currentTabs) =>
              currentTabs.map((ct) =>
                ct.id === latestTab.id ? { ...ct, hasExternalChange: false } : ct
              )
            );
          }
          return;
        }

        if (!latestTab.isDirty) {
          setTabs((currentTabs) =>
            currentTabs.map((ct) =>
              ct.id === latestTab.id && !ct.isDirty
                ? {
                    ...ct,
                    content: diskContent,
                    originalContent: diskContent,
                    hasExternalChange: false,
                  }
                : ct
            )
          );
          if (isDiagramFile(latestTab.path)) {
            window.dispatchEvent(
              new CustomEvent('agy:diagram-file-saved', { detail: { path: latestTab.path } })
            );
          }
          if (activeTabIdRef.current === latestTab.id) {
            showToast(`Reloaded "${latestTab.name}" (updated on disk)`);
          }
        } else if (diskContent === latestTab.content) {
          setTabs((currentTabs) =>
            currentTabs.map((ct) =>
              ct.id === latestTab.id
                ? { ...ct, originalContent: diskContent, isDirty: false, hasExternalChange: false }
                : ct
            )
          );
        } else if (!latestTab.hasExternalChange) {
          setTabs((currentTabs) =>
            currentTabs.map((ct) =>
              ct.id === latestTab.id ? { ...ct, hasExternalChange: true } : ct
            )
          );
        }
      } catch (err) {
        if (force) {
          const msg = err instanceof Error ? err.message : String(err);
          showToast(`Could not reload "${tab.name}": ${msg}`, 'error', 4000);
        }
      }
    },
    [normalizePathKey, showToast]
  );

  // Real-time filesystem events from native Wails backend watcher
  useEffect(() => {
    const unsubFile = onFileChanged((changedPath) => {
      if (isDiagramFile(changedPath)) {
        window.dispatchEvent(
          new CustomEvent('agy:diagram-file-saved', { detail: { path: changedPath } })
        );
      }
      void syncTabFromDisk(changedPath, { force: false });
      schedulePeopleRefresh();
      scheduleTasksRefresh();
    });

    const unsubTree = onTreeChanged(() => {
      fetchWorkspaceTree().then(setTree).catch(console.error);
      fetchGitStatus().then(setGitStatus).catch(console.error);
      schedulePeopleRefresh();
      scheduleTasksRefresh();
    });

    return () => {
      unsubFile();
      unsubTree();
    };
  }, [syncTabFromDisk, schedulePeopleRefresh, scheduleTasksRefresh]);

  // Fallback external-change detection on window focus, visibility change, and 3s interval
  // (ensures background AI edits reload reliably on cloud mounts like Google Drive/rclone, Windows, or standalone files)
  useEffect(() => {
    const checkActiveTab = () => {
      if (document.visibilityState !== 'visible') return;
      const currentId = activeTabIdRef.current;
      if (!currentId || currentId.startsWith('untitled-')) return;
      const currentTab = tabsRef.current.find((t) => t.id === currentId);
      if (!currentTab) return;
      void syncTabFromDisk(currentTab.path, { force: false });
    };

    const handleFocus = () => {
      // Check all open saved tabs when returning to the app
      for (const tab of tabsRef.current) {
        if (!tab.id.startsWith('untitled-')) {
          void syncTabFromDisk(tab.path, { force: false });
        }
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', checkActiveTab);
    const interval = window.setInterval(checkActiveTab, 3000);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', checkActiveTab);
      window.clearInterval(interval);
    };
  }, [syncTabFromDisk]);

  const EDITABLE_EXTENSIONS = new Set([
    'md', 'markdown', 'txt', 'json', 'yaml', 'yml', 'toml', 'csv', 'log',
    'ini', 'env', 'sh', 'bash', 'zsh', 'py', 'js', 'jsx', 'ts', 'tsx',
    'css', 'scss', 'xml', 'sql', 'go', 'rs', 'c', 'h',
    'cpp', 'hpp', 'java', 'rb', 'php', 'conf', 'cfg', 'base',
    'mmd', 'mermaid', 'excalidraw',
  ]);

  const isEditableTextFile = (filePath: string): boolean => {
    const fileName = (filePath.split(/[/\\]/).pop() || filePath).toLowerCase();
    if (fileName === 'dockerfile' || fileName === 'makefile' || fileName === 'license' || fileName === 'readme') {
      return true;
    }
    const dotIndex = fileName.lastIndexOf('.');
    if (dotIndex === -1 || dotIndex === 0) {
      // Dotfiles like .gitignore, .env or extensionless text files
      return fileName.startsWith('.');
    }
    const ext = fileName.slice(dotIndex + 1);
    return EDITABLE_EXTENSIONS.has(ext);
  };

  // Open a file with the OS default application
  const handleOpenWithDefaultApp = useCallback(async (filePath: string) => {
    const name = filePath.split(/[/\\]/).pop() || filePath;
    try {
      await openWithDefaultApp(filePath);
      showToast(`Opened "${name}" in default app`);
    } catch (err) {
      console.error(`Failed to open ${filePath} externally:`, err);
      showToast(`Could not open "${name}" externally`, 'error', 3000);
    }
  }, [showToast]);

  const handleRevealInExplorer = useCallback((filePath: string) => {
    if (isUntitledPath(filePath) || !isPathInTree(tree, filePath)) return;
    setActiveSidebar('explorer');
    revealSeqRef.current += 1;
    setRevealRequest({ path: filePath, nonce: revealSeqRef.current });
  }, [tree]);

  const handleRevealFolderInExplorer = useCallback((folderPath: string) => {
    if (!isPathInTree(tree, folderPath)) return;
    setActiveSidebar('explorer');
    revealSeqRef.current += 1;
    setRevealRequest({ path: folderPath, nonce: revealSeqRef.current, expandTarget: true });
  }, [tree]);

  const handleRevealHandled = useCallback((nonce: number) => {
    setRevealRequest((prev) => (prev?.nonce === nonce ? null : prev));
  }, []);

  const handleRevealInFileManager = useCallback(async (filePath: string) => {
    if (isUntitledPath(filePath)) return;
    const name = filePath.split(/[/\\]/).pop() || filePath;
    try {
      await revealInFileManager(filePath);
    } catch (err) {
      console.error(`Failed to reveal ${filePath} in file manager:`, err);
      showToast(`Could not reveal "${name}" in file manager`, 'error', 3000);
    }
  }, [showToast]);

  // Open a file into a tab (or OS default app if non-text)
  const handleOpenFile = async (filePath: string, line?: number) => {
    if (!isEditableTextFile(filePath)) {
      await handleOpenWithDefaultApp(filePath);
      return;
    }

    // Check if already open
    const existing = tabsRef.current.find((t) => t.path === filePath);
    if (existing) {
      if (line !== undefined) {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === existing.id ? { ...t, cursorLine: line, cursorLineNonce: Date.now() } : t
          )
        );
      }
      setActiveTabId(existing.id);
      touchRecentFile(filePath);
      return;
    }

    try {
      const content = await readFile(filePath);
      const name = filePath.split(/[/\\]/).pop() || filePath;
      const newTab: TabItem = {
        id: filePath,
        path: filePath,
        name,
        content,
        originalContent: content,
        isDirty: false,
        cursorLine: line,
        cursorLineNonce: line !== undefined ? Date.now() : undefined,
      };
      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(filePath);
      touchRecentFile(filePath);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Could not open "${filePath}": ${msg}`, 'error', 4000);
    }
  };

  const untitledSeqRef = useRef(0);

  const newNoteConfig = useMemo<NewNoteConfig>(
    () => ({
      useDatedFilename: editorSettings.newNoteUseDatedFilename,
      dateFormatMode: editorSettings.newNoteDateFormatMode,
      customDateFormat: editorSettings.newNoteDateFormat,
      calendarDateFormat: editorSettings.calendarNoteDateFormat,
      filenamePattern: editorSettings.newNoteFilenamePattern,
      useTemplate: editorSettings.newNoteUseTemplate,
      template: editorSettings.newNoteTemplate,
    }),
    [
      editorSettings.newNoteUseDatedFilename,
      editorSettings.newNoteDateFormatMode,
      editorSettings.newNoteDateFormat,
      editorSettings.calendarNoteDateFormat,
      editorSettings.newNoteFilenamePattern,
      editorSettings.newNoteUseTemplate,
      editorSettings.newNoteTemplate,
    ]
  );

  const workspaceNewNoteFolder = useMemo(
    () =>
      resolveWorkspaceNewNoteFolderConfig(
        editorSettings.newNoteFoldersByWorkspace,
        workspaceInfo?.workspace
      ),
    [editorSettings.newNoteFoldersByWorkspace, workspaceInfo?.workspace]
  );

  // Create new note directly in the configured predefined folder, or as an unsaved untitled tab
  const handleNewTab = useCallback(async () => {
    const wsPath = workspaceInfo?.workspace || '';
    if (
      wsPath &&
      workspaceNewNoteFolder.enabled &&
      validateNewNoteFolderPattern(workspaceNewNoteFolder.folderPattern).valid
    ) {
      const now = new Date();
      const dateFormat = resolveNewNoteDateFormat(newNoteConfig);
      const target = buildPredefinedNoteTarget({
        folderPattern: workspaceNewNoteFolder.folderPattern,
        collisionBehavior: workspaceNewNoteFolder.collisionBehavior,
        config: newNoteConfig,
        treeRoot: tree,
        now,
      });

      if (target.shouldOpenExisting) {
        await handleOpenFile(target.relativePath);
        return;
      }

      const joinRel = (name: string) =>
        target.folderPath ? `${target.folderPath}/${name}` : name;

      try {
        let createdPath = target.relativePath;
        if (workspaceNewNoteFolder.collisionBehavior === 'open-existing') {
          try {
            await createFile(createdPath, false);
          } catch (createErr) {
            const msg = createErr instanceof Error ? createErr.message : String(createErr);
            if (msg.toLowerCase().includes('already exists')) {
              await loadWorkspace();
              await handleOpenFile(createdPath);
              return;
            }
            throw createErr;
          }
        } else {
          const tried = new Set<string>();
          let candidateName = target.fileName;
          let created = false;
          for (let attempt = 0; attempt < 10; attempt++) {
            const candidatePath = joinRel(candidateName);
            tried.add(candidateName);
            try {
              await createFile(candidatePath, false);
              createdPath = candidatePath;
              created = true;
              break;
            } catch (createErr) {
              const msg = createErr instanceof Error ? createErr.message : String(createErr);
              if (!msg.toLowerCase().includes('already exists')) {
                throw createErr;
              }
              candidateName = deduplicateGeneratedFilename(target.fileName, (c) => tried.has(c));
            }
          }
          if (!created) {
            throw new Error(`Could not allocate a unique filename in "${target.folderPath || '/'}"`);
          }
        }

        if (newNoteConfig.useTemplate) {
          const content = renderNewNoteTemplate(newNoteConfig.template, {
            title: '',
            dateFormat,
            now,
          });
          await saveFile(createdPath, content);
        }
        await loadWorkspace();
        await handleOpenFile(createdPath);
        showToast(`Created "${createdPath}"`);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(`Could not create new note: ${msg}`, 'error', 4000);
        return;
      }
    }

    untitledSeqRef.current += 1;
    const id = `untitled-${Date.now()}-${untitledSeqRef.current}.md`;
    const now = new Date();
    const existingTabNames = tabsRef.current.map((t) => t.name);
    const { name, title } = buildNewTabNoteMetadata(newNoteConfig, existingTabNames, now);
    const dateFormat = resolveNewNoteDateFormat(newNoteConfig);
    const content = newNoteConfig.useTemplate
      ? renderNewNoteTemplate(newNoteConfig.template, { title, dateFormat, now })
      : '';
    const newTab: TabItem = {
      id,
      path: id,
      name,
      content,
      originalContent: '',
      isDirty: true,
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(id);
  }, [newNoteConfig, workspaceInfo?.workspace, workspaceNewNoteFolder, tree, loadWorkspace, showToast]);

  // Create new untitled Mermaid diagram tab
  const handleNewMermaidTab = () => {
    const id = `untitled-${Date.now()}.mmd`;
    const newTab: TabItem = {
      id,
      path: id,
      name: 'Untitled.mmd',
      content: STARTER_MERMAID_TEMPLATE,
      originalContent: '',
      isDirty: true,
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(id);
  };

  // Create new untitled Excalidraw drawing tab
  const handleNewExcalidrawTab = () => {
    const id = `untitled-${Date.now()}.excalidraw`;
    const starter = createStarterExcalidrawJson();
    const newTab: TabItem = {
      id,
      path: id,
      name: 'Untitled.excalidraw',
      content: starter,
      originalContent: '',
      isDirty: true,
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(id);
  };

  // Normalize a native OS file path relative to the active workspace when inside it
  const resolveTabPath = useCallback((selectedPath: string, wsRoot: string): string => {
    if (!wsRoot) return selectedPath;
    const normSel = selectedPath.replace(/\\/g, '/');
    const normRoot = wsRoot.replace(/\\/g, '/').replace(/\/+$/, '');
    const isWindows = /^[a-zA-Z]:\//.test(normRoot) || /^[a-zA-Z]:\//.test(normSel);
    const cmpSel = isWindows ? normSel.toLowerCase() : normSel;
    const cmpRoot = isWindows ? normRoot.toLowerCase() : normRoot;
    if (cmpSel.startsWith(cmpRoot + '/')) {
      return normSel.slice(normRoot.length + 1);
    }
    return selectedPath;
  }, []);

  // Save As via native OS dialog (replaces untitled tab in place, or refreshes target tab)
  const handleSaveAs = useCallback(
    async (tabId?: string, customContent?: string): Promise<boolean> => {
      const targetId = tabId || activeTabId;
      const currentTab = tabsRef.current.find((t) => t.id === targetId);
      if (!currentTab) return false;

      const contentToSave = customContent !== undefined ? customContent : currentTab.content;
      try {
        const defaultName = currentTab.name || 'note.md';
        const destPath = await saveFileDialog('Save File As', defaultName);
        if (!destPath) return false;

        await saveFileAs(destPath, contentToSave);
        await loadWorkspace();
        const wsRoot = workspaceInfo?.workspace || '';
        const tabPath = resolveTabPath(destPath, wsRoot);
        const tabName = tabPath.split(/[/\\]/).pop() || tabPath;

        const isUntitled = currentTab.id.startsWith('untitled-');
        setTabs((prev) => {
          const existingIdx = prev.findIndex((t) => t.path === tabPath && t.id !== currentTab.id);
          if (isUntitled) {
            if (existingIdx !== -1) {
              // Overwrote another already-open file: drop untitled tab and refresh target tab
              return prev
                .filter((t) => t.id !== currentTab.id)
                .map((t) =>
                  t.path === tabPath
                    ? { ...t, content: contentToSave, originalContent: contentToSave, isDirty: false }
                    : t
                );
            }
            // Replace untitled tab in place
            return prev.map((t) =>
              t.id === currentTab.id
                ? {
                    ...t,
                    id: tabPath,
                    path: tabPath,
                    name: tabName,
                    content: contentToSave,
                    originalContent: contentToSave,
                    isDirty: false,
                  }
                : t
            );
          }
          if (existingIdx !== -1) {
            return prev.map((t) =>
              t.path === tabPath
                ? { ...t, content: contentToSave, originalContent: contentToSave, isDirty: false }
                : t
            );
          }
          if (tabPath === currentTab.path) {
            return prev.map((t) =>
              t.id === currentTab.id
                ? { ...t, content: contentToSave, originalContent: contentToSave, isDirty: false }
                : t
            );
          }
          return [
            ...prev,
            {
              id: tabPath,
              path: tabPath,
              name: tabName,
              content: contentToSave,
              originalContent: contentToSave,
              isDirty: false,
            },
          ];
        });

        if (isUntitled && tabViewStatesRef.current[currentTab.id]) {
          tabViewStatesRef.current[tabPath] = tabViewStatesRef.current[currentTab.id];
          delete tabViewStatesRef.current[currentTab.id];
        }
        setActiveTabId(tabPath);
        touchRecentFile(tabPath);
        if (isDiagramFile(tabPath)) {
          window.dispatchEvent(
            new CustomEvent('agy:diagram-file-saved', { detail: { path: tabPath } })
          );
        }
        showToast(`Saved "${tabName}"`);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('Failed to save file as', err);
        showToast(`Could not save file: ${msg}`, 'error', 4000);
        return false;
      }
    },
    [activeTabId, workspaceInfo?.workspace, loadWorkspace, resolveTabPath, touchRecentFile, showToast]
  );

  // Save active file or specified tab
  const handleSaveFile = useCallback(
    async (tabId?: string, customContent?: string, isAutoSave = false): Promise<boolean> => {
      const targetId = tabId || activeTabId;
      if (!targetId) return false;
      const tab = tabsRef.current.find((t) => t.id === targetId);
      if (!tab) return false;

      const contentToSave = customContent !== undefined ? customContent : tab.content;

      // Never auto-write literal `untitled-*.md` files; prompt Save As on manual save
      if (tab.id.startsWith('untitled-')) {
        if (isAutoSave) return false;
        return handleSaveAs(tab.id, contentToSave);
      }

      try {
        markPathRecentlySaved(tab.path);
        await saveFile(tab.path, contentToSave);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === targetId
              ? {
                  ...t,
                  content: contentToSave,
                  originalContent: contentToSave,
                  isDirty: false,
                  hasExternalChange: false,
                }
              : t
          )
        );
        if (isDiagramFile(tab.path)) {
          window.dispatchEvent(
            new CustomEvent('agy:diagram-file-saved', { detail: { path: tab.path } })
          );
        }
        touchRecentFile(tab.path);
        loadWorkspace();
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`Failed to save file: ${err}`);
        showToast(`Could not save "${tab.name}": ${msg}`, 'error', 4000);
        return false;
      }
    },
    [activeTabId, handleSaveAs, loadWorkspace, markPathRecentlySaved, touchRecentFile, showToast]
  );

  // People database callbacks
  const handleInspectPerson = useCallback((personPath: string) => {
    setSelectedPersonPath(personPath);
    setActiveSidebar('people');
  }, []);

  const handleQuickCreatePerson = useCallback(
    async (name: string): Promise<Person | null> => {
      const cleanName = name.trim();
      if (!cleanName) return null;
      try {
        const created = await createPerson(peopleFolderRef.current, {
          name: cleanName,
          role: '',
          org: '',
          email: '',
          aliases: [],
          tags: [],
        });
        showToast(`Created person "${created.name}"`);
        await loadWorkspace();
        await refreshPeopleIndex();
        return created;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(`Could not create person: ${msg}`, 'error', 4000);
        return null;
      }
    },
    [loadWorkspace, refreshPeopleIndex, showToast]
  );

  const handleSubmitPersonForm = useCallback(
    async (input: PersonInput) => {
      if (personFormState.mode === 'edit' && personFormState.person) {
        const targetPath = personFormState.person.path;
        markPathRecentlySaved(targetPath);
        const updated = await updatePersonMetadata(targetPath, input);
        showToast(`Updated "${updated.name}"`);
        await syncTabFromDisk(targetPath, {
          force: true,
          skipConfirm: true,
          silentIfUnchanged: true,
        });
        await refreshPeopleIndex();
        return;
      }

      const created = await createPerson(peopleFolderRef.current, input);
      showToast(`Created person "${created.name}"`);
      await loadWorkspace();
      await refreshPeopleIndex();
      setSelectedPersonPath(created.path);
      if (personFormState.onCreated) {
        personFormState.onCreated(created);
      }
    },
    [
      personFormState,
      markPathRecentlySaved,
      syncTabFromDisk,
      loadWorkspace,
      refreshPeopleIndex,
      showToast,
    ]
  );

  const handleInsertPersonMention = useCallback(
    (person: Person) => {
      const current = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
      if (!current || isDiagramFile(current.path)) return;
      const link = buildPersonLinkMarkdown(current.path, person);
      window.dispatchEvent(
        new CustomEvent('agy:insert-inline-link', {
          detail: { label: link.label, href: link.href },
        })
      );
    },
    []
  );

  const handleTogglePersonTask = useCallback(
    async (notePath: string, lineNumber: number) => {
      try {
        const normTarget = normalizePathKey(notePath);
        const openTab = tabsRef.current.find(
          (t) => !t.id.startsWith('untitled-') && normalizePathKey(t.path) === normTarget
        );
        if (openTab && openTab.isDirty) {
          await handleSaveFile(openTab.id, openTab.content, true);
        }

        markPathRecentlySaved(notePath);
        await toggleTask(notePath, lineNumber);

        if (openTab) {
          await syncTabFromDisk(openTab.path, {
            force: true,
            skipConfirm: true,
            silentIfUnchanged: true,
          });
        }
        await Promise.all([refreshPeopleIndex(), refreshTasksIndex()]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(`Could not toggle task: ${msg}`, 'error', 4000);
      }
    },
    [normalizePathKey, handleSaveFile, markPathRecentlySaved, syncTabFromDisk, refreshPeopleIndex, refreshTasksIndex, showToast]
  );

  const handleUpdateTaskDueDate = useCallback(
    async (notePath: string, lineNumber: number, dueDate: string) => {
      try {
        const normTarget = normalizePathKey(notePath);
        const openTab = tabsRef.current.find(
          (t) => !t.id.startsWith('untitled-') && normalizePathKey(t.path) === normTarget
        );
        if (openTab && openTab.isDirty) {
          await handleSaveFile(openTab.id, openTab.content, true);
        }

        markPathRecentlySaved(notePath);
        await updateTaskDueDate(notePath, lineNumber, dueDate, editorSettings.tasksDueDateFormat);

        if (openTab) {
          await syncTabFromDisk(openTab.path, {
            force: true,
            skipConfirm: true,
            silentIfUnchanged: true,
          });
        }
        await Promise.all([refreshPeopleIndex(), refreshTasksIndex()]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(`Could not update task due date: ${msg}`, 'error', 4000);
      }
    },
    [
      normalizePathKey,
      handleSaveFile,
      markPathRecentlySaved,
      editorSettings.tasksDueDateFormat,
      syncTabFromDisk,
      refreshPeopleIndex,
      refreshTasksIndex,
      showToast,
    ]
  );

  // Flush or confirm unsaved changes across a set of tabs before destructive actions
  const confirmOrSaveDirtyTabs = useCallback(
    async (targetTabs: TabItem[], actionLabel: string): Promise<boolean> => {
      const dirtyTabs = targetTabs.filter((t) => t.isDirty);
      if (dirtyTabs.length === 0) return true;

      const dirtyNamed = dirtyTabs.filter((t) => !t.id.startsWith('untitled-'));
      const dirtyUntitled = dirtyTabs.filter((t) => t.id.startsWith('untitled-'));

      if (autoSave) {
        for (const tab of dirtyNamed) {
          const ok = await handleSaveFile(tab.id, tab.content, false);
          if (!ok) return false;
        }
        if (dirtyUntitled.length > 0) {
          const names = dirtyUntitled.map((t) => t.name).join(', ');
          if (
            !confirm(
              `You have unsaved untitled notes (${names}). Discard them and ${actionLabel}?`
            )
          ) {
            return false;
          }
        }
        return true;
      }

      const names = dirtyTabs.map((t) => t.name).join(', ');
      if (confirm(`Save changes to ${names} before ${actionLabel}?`)) {
        for (const tab of dirtyTabs) {
          const ok = await handleSaveFile(tab.id, tab.content, false);
          if (!ok) return false;
        }
        return true;
      }
      return confirm(`Discard unsaved changes to ${names} and ${actionLabel}?`);
    },
    [autoSave, handleSaveFile]
  );

  // Select tab (with auto-save on previous tab if dirty)
  const handleSelectTab = (id: string) => {
    if (activeTabId && activeTabId !== id) {
      const currentTab = tabsRef.current.find((t) => t.id === activeTabId);
      if (currentTab?.isDirty && autoSave && !currentTab.id.startsWith('untitled-')) {
        void handleSaveFile(activeTabId, currentTab.content, true);
      }
    }
    const nextTab = tabsRef.current.find((t) => t.id === id);
    if (nextTab) {
      touchRecentFile(nextTab.path);
    }
    setActiveTabId(id);
  };

  // Close tab
  const handleCloseTab = useCallback(
    async (id: string, e?: React.MouseEvent, skipClosedHistory = false) => {
      if (e) e.stopPropagation();
      const tabToClose = tabsRef.current.find((t) => t.id === id);
      if (!tabToClose) return;

      if (tabToClose.isDirty && !skipClosedHistory) {
        const isUntitled = tabToClose.id.startsWith('untitled-');
        if (autoSave && !isUntitled) {
          const ok = await handleSaveFile(tabToClose.id, tabToClose.content, false);
          if (!ok) return;
        } else if (confirm(`Save changes to ${tabToClose.name} before closing?`)) {
          const ok = await handleSaveFile(tabToClose.id, tabToClose.content, false);
          if (!ok) return;
        }
      }

      openTabIdsRef.current.delete(id);
      delete tabViewStatesRef.current[id];

      if (!skipClosedHistory && isTrackableRecentPath(tabToClose.path)) {
        setClosedTabs((prev) =>
          [tabToClose.path, ...prev.filter((p) => p !== tabToClose.path)].slice(0, 20)
        );
      }

      const nextTabs = tabsRef.current.filter((t) => t.id !== id);
      setTabs(nextTabs);
      if (activeTabId === id) {
        setActiveTabId(nextTabs.length > 0 ? nextTabs[nextTabs.length - 1].id : null);
      }
    },
    [activeTabId, autoSave, handleSaveFile]
  );

  // Close all other tabs except target
  const handleCloseOtherTabs = useCallback(
    async (id: string) => {
      const others = tabsRef.current.filter((t) => t.id !== id);
      if (others.length === 0) return;

      const proceed = await confirmOrSaveDirtyTabs(others, 'closing other tabs');
      if (!proceed) return;

      for (const tab of others) {
        openTabIdsRef.current.delete(tab.id);
        delete tabViewStatesRef.current[tab.id];
      }

      const closingPaths = others
        .filter((t) => isTrackableRecentPath(t.path))
        .map((t) => t.path);
      if (closingPaths.length > 0) {
        setClosedTabs((prevClosed) =>
          [...closingPaths.reverse(), ...prevClosed.filter((p) => !closingPaths.includes(p))].slice(
            0,
            20
          )
        );
      }

      setTabs((prev) => prev.filter((t) => t.id === id));
      setActiveTabId(id);
    },
    [confirmOrSaveDirtyTabs]
  );

  // Quit app safely after flushing or confirming dirty tabs
  const handleQuitApp = useCallback(async () => {
    const proceed = await confirmOrSaveDirtyTabs(tabsRef.current, 'quitting');
    if (!proceed) return;
    quitApp();
  }, [confirmOrSaveDirtyTabs]);

  // Reopen the most recently closed tab (Ctrl+Shift+T)
  const handleReopenClosedTab = useCallback(async () => {
    const openPaths = new Set(tabs.map((t) => t.path));
    const idx = closedTabs.findIndex((p) => !openPaths.has(p));
    if (idx === -1) {
      showToast('No recently closed tabs to reopen', 'error', 1800);
      return;
    }
    const targetPath = closedTabs[idx];
    setClosedTabs((prev) => prev.filter((_, i) => i !== idx));
    await handleOpenFile(targetPath);
  }, [tabs, closedTabs, showToast]);

  const updateBookmarks = useCallback(
    (updater: (prev: BookmarksData) => BookmarksData) => {
      const next = updater(bookmarksRef.current);
      if (next === bookmarksRef.current) return;
      bookmarksRef.current = next;
      setBookmarks(next);
      lastBookmarksSaveAtRef.current = Date.now();
      setRecentFiles((prev) => syncRecentPinsWithBookmarks(prev, next));
      void saveBookmarks(next).catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(`Could not save bookmarks: ${msg}`, 'error', 3500);
      });
    },
    [showToast]
  );

  const handleTogglePinNote = useCallback(
    (path: string) => {
      if (isUntitledPath(path)) return;
      const name = path.split(/[/\\]/).pop() || path;
      const alreadyPinned = isPathPinned(bookmarksRef.current, path);
      if (alreadyPinned || isPathInTree(tree, path)) {
        updateBookmarks((prev) => togglePinnedNote(prev, path));
        showToast(alreadyPinned ? `Unpinned "${name}"` : `Pinned "${name}"`);
        return;
      }
      // External absolute paths opened outside the workspace stay in local Recent pins
      setRecentFiles((prev) => togglePinRecentFile(prev, path));
    },
    [tree, updateBookmarks, showToast]
  );

  const handleOpenBookmarkModal = useCallback(
    (target: { path: string; isDir: boolean }) => {
      if (!isWorkspaceBookmarkablePath(tree, target.path)) return;
      setBookmarkModalTarget(target);
    },
    [tree]
  );

  const handleCreateBookmarkGroup = useCallback(
    (name: string, color: string): BookmarkGroup => {
      const { data: next, group } = createBookmarkGroup(bookmarksRef.current, name, color);
      bookmarksRef.current = next;
      setBookmarks(next);
      lastBookmarksSaveAtRef.current = Date.now();
      void saveBookmarks(next).catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(`Could not save bookmark group: ${msg}`, 'error', 3500);
      });
      return group;
    },
    [showToast]
  );

  const handleSaveBookmarkMemberships = useCallback(
    (targetGroupIds: string[], customLabel: string) => {
      if (!bookmarkModalTarget) return;
      const target = bookmarkModalTarget;
      updateBookmarks((prev) =>
        setItemGroupMemberships(prev, { ...target, label: customLabel }, targetGroupIds)
      );
      const baseName = target.path.split('/').pop() || target.path;
      showToast(
        targetGroupIds.length > 0
          ? `Updated bookmarks for "${baseName}"`
          : `Removed "${baseName}" from bookmark groups`
      );
    },
    [bookmarkModalTarget, updateBookmarks, showToast]
  );

  const handleOpenAllInGroup = useCallback(
    async (group: BookmarkGroup) => {
      const paths = collectOpenableGroupNotePaths(group, tree);
      if (paths.length === 0) {
        showToast(`No openable notes in "${group.name}"`, 'error', 2200);
        return;
      }
      let openedCount = 0;
      for (const p of paths) {
        try {
          await handleOpenFile(p);
          openedCount += 1;
        } catch (err) {
          console.warn(`Failed to open grouped bookmark ${p}:`, err);
        }
      }
      if (openedCount > 0) {
        showToast(
          `Opened ${openedCount} ${openedCount === 1 ? 'note' : 'notes'} from "${group.name}"`
        );
      }
    },
    [tree, showToast]
  );

  const handleTogglePinRecent = useCallback(
    (path: string) => {
      handleTogglePinNote(path);
    },
    [handleTogglePinNote]
  );

  const handleRemoveRecent = useCallback((path: string) => {
    setRecentFiles((prev) => removeRecentFile(prev, path));
  }, []);

  const handleClearRecent = useCallback(() => {
    setRecentFiles((prev) => clearRecentFiles(prev, false));
    showToast('Cleared recent files');
  }, [showToast]);

  // Copy note file name
  const copyFileName = useCallback((path: string) => {
    const name = path.split(/[/\\]/).pop() || path;
    navigator.clipboard.writeText(name);
    showToast(`Copied file name: "${name}"`);
  }, [showToast]);

  // Copy relative path from workspace root
  const copyRelativePath = useCallback((path: string) => {
    const wsRoot = workspaceInfo?.workspace || '';
    const relPath = resolveTabPath(path, wsRoot);
    navigator.clipboard.writeText(relPath);
    showToast(`Copied relative path: "${relPath}"`);
  }, [workspaceInfo?.workspace, resolveTabPath, showToast]);

  // Copy full absolute path
  const copyFullPath = useCallback((path: string) => {
    const wsRoot = workspaceInfo?.workspace || '';
    const isAbs = path.startsWith('/') || /^[a-zA-Z]:[/\\]/.test(path);
    let fullPath = path;
    if (wsRoot && !isAbs) {
      const sep = wsRoot.includes('\\') ? '\\' : '/';
      const cleanRoot = wsRoot.replace(/[/\\]+$/, '');
      const cleanRel = path.replace(/^[/\\]+/, '').replace(/[/\\]/g, sep);
      fullPath = `${cleanRoot}${sep}${cleanRel}`;
    }
    navigator.clipboard.writeText(fullPath);
    showToast(`Copied full path to clipboard`);
  }, [workspaceInfo?.workspace, showToast]);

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

  // Create file or folder in workspace
  const handleCreateFile = async (parentPath: string, name: string, isDir: boolean) => {
    const fullPath = parentPath ? `${parentPath}/${name}` : name;
    try {
      await createFile(fullPath, isDir);
      if (!isDir) {
        if (isMermaidFile(fullPath)) {
          await saveFile(fullPath, STARTER_MERMAID_TEMPLATE);
        } else if (isObsidianExcalidrawFile(fullPath)) {
          await saveFile(fullPath, createStarterObsidianExcalidrawMd());
        } else if (isExcalidrawFile(fullPath)) {
          await saveFile(fullPath, createStarterExcalidrawJson());
        } else if (newNoteConfig.useTemplate && isStandardMarkdownFilename(fullPath)) {
          const dateFormat = resolveNewNoteDateFormat(newNoteConfig);
          const title = extractTitleFromNoteFilename(name, dateFormat);
          const content = renderNewNoteTemplate(newNoteConfig.template, {
            title,
            dateFormat,
          });
          await saveFile(fullPath, content);
        }
      }
      await loadWorkspace();
      if (!isDir && isEditableTextFile(fullPath)) {
        await handleOpenFile(fullPath);
      }
      showToast(`Created ${isDir ? 'folder' : 'file'} "${name}"`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Could not create "${name}": ${msg}`, 'error', 4000);
    }
  };

  // Remap a workspace-relative path when a file or parent folder moves/renames
  const remapMovedPath = (p: string, oldPath: string, newPath: string): string => {
    if (p === oldPath) return newPath;
    const prefix = `${oldPath}/`;
    if (p.startsWith(prefix)) {
      return newPath + p.slice(oldPath.length);
    }
    return p;
  };

  // Move or rename a file or folder, syncing open tabs, view states, and rewritten Markdown links
  const handleMoveOrRenameItem = async (
    oldPath: string,
    newPath: string,
    verb: 'Renamed' | 'Moved'
  ): Promise<boolean> => {
    if (oldPath === newPath) return true;

    try {
      // Flush dirty open workspace tabs to disk so link rewriting operates on latest edits
      const dirtyTabs = tabs.filter((t) => t.isDirty && !t.id.startsWith('untitled-'));
      for (const tab of dirtyTabs) {
        await saveFile(tab.path, tab.content);
      }
      if (dirtyTabs.length > 0) {
        setTabs((prev) =>
          prev.map((t) =>
            t.isDirty && !t.id.startsWith('untitled-')
              ? { ...t, originalContent: t.content, isDirty: false }
              : t
          )
        );
      }

      const result = await renameFile(oldPath, newPath);
      await loadWorkspace();

      // Remap saved view states and openTabIds for moved file or folder children
      const nextViewStates: Record<string, TabViewState> = {};
      for (const [key, state] of Object.entries(tabViewStatesRef.current)) {
        const mappedKey = remapMovedPath(key, oldPath, newPath);
        nextViewStates[mappedKey] = state;
      }
      tabViewStatesRef.current = nextViewStates;

      const updatedFilesSet = new Set<string>(result?.updatedFiles || []);

      // Reload disk content for any open tabs whose links were rewritten
      const refreshedContentMap = new Map<string, string>();
      const pathsToReload = tabs
        .map((t) => remapMovedPath(t.path, oldPath, newPath))
        .filter((mappedPath) => updatedFilesSet.has(mappedPath));

      await Promise.all(
        pathsToReload.map(async (p) => {
          try {
            const fresh = await readFile(p);
            refreshedContentMap.set(p, fresh);
          } catch (readErr) {
            console.warn(`Failed to reload updated tab ${p}:`, readErr);
          }
        })
      );

      setTabs((prev) =>
        prev.map((t) => {
          const mappedPath = remapMovedPath(t.path, oldPath, newPath);
          const pathChanged = mappedPath !== t.path;
          const freshContent = refreshedContentMap.get(mappedPath);
          if (!pathChanged && freshContent === undefined) {
            return t;
          }
          const nextName = mappedPath.split('/').pop() || mappedPath;
          return {
            ...t,
            id: mappedPath,
            path: mappedPath,
            name: nextName,
            ...(freshContent !== undefined
              ? { content: freshContent, originalContent: freshContent, isDirty: false }
              : {}),
          };
        })
      );

      if (activeTabId) {
        const mappedActive = remapMovedPath(activeTabId, oldPath, newPath);
        if (mappedActive !== activeTabId) {
          setActiveTabId(mappedActive);
        }
      }

      setRecentFiles((prev) => remapRecentFilesForMove(prev, oldPath, newPath));
      setClosedTabs((prev) => prev.map((p) => remapMovedPath(p, oldPath, newPath)));
      const remappedBookmarks = remapBookmarksForMove(bookmarksRef.current, oldPath, newPath);
      if (remappedBookmarks.changed) {
        updateBookmarks(() => remappedBookmarks.data);
      }

      // Keep the workspace's configured People folder & active inspector synced on folder rename/move
      const remappedPeopleFolder = remapPeopleFolderForMove(
        peopleFolderRef.current,
        oldPath,
        newPath,
        Boolean(result?.isDir)
      );
      const remappedExcludedFolders = remapExcludedFoldersForMove(
        tasksExcludedFoldersRef.current,
        oldPath,
        newPath,
        Boolean(result?.isDir)
      );
      const wsNewNoteFolder = workspaceInfo?.workspace
        ? resolveWorkspaceNewNoteFolderConfig(
            editorSettingsRef.current.newNoteFoldersByWorkspace,
            workspaceInfo.workspace
          )
        : null;
      const remappedNewNotePattern = wsNewNoteFolder
        ? remapNewNoteFolderPatternForMove(
            wsNewNoteFolder.folderPattern,
            oldPath,
            newPath,
            Boolean(result?.isDir)
          )
        : null;
      if (
        (remappedPeopleFolder || remappedExcludedFolders || remappedNewNotePattern !== null) &&
        workspaceInfo?.workspace
      ) {
        const wsKey = normalizeWorkspaceKey(workspaceInfo.workspace);
        setEditorSettings((prev) => {
          const nextSettings: EditorSettings = {
            ...prev,
            ...(remappedPeopleFolder
              ? {
                  peopleFoldersByWorkspace: {
                    ...(prev.peopleFoldersByWorkspace || {}),
                    [wsKey]: remappedPeopleFolder,
                  },
                }
              : {}),
            ...(remappedExcludedFolders
              ? {
                  tasksExcludedFoldersByWorkspace: {
                    ...(prev.tasksExcludedFoldersByWorkspace || {}),
                    [wsKey]: remappedExcludedFolders,
                  },
                }
              : {}),
            ...(remappedNewNotePattern !== null
              ? {
                  newNoteFoldersByWorkspace: {
                    ...(prev.newNoteFoldersByWorkspace || {}),
                    [wsKey]: {
                      ...resolveWorkspaceNewNoteFolderConfig(
                        prev.newNoteFoldersByWorkspace,
                        workspaceInfo.workspace
                      ),
                      folderPattern: remappedNewNotePattern,
                    },
                  },
                }
              : {}),
          };
          saveSettings(nextSettings);
          return nextSettings;
        });
      }
      setSelectedPersonPath((prev) => (prev ? remapMovedPath(prev, oldPath, newPath) : prev));

      const itemName = newPath.split('/').pop() || newPath;
      const linkCount = result?.updatedLinks || 0;
      const fileCount = result?.updatedFiles?.length || 0;
      if (linkCount > 0) {
        const linkLabel = linkCount === 1 ? 'link' : 'links';
        const fileLabel = fileCount === 1 ? 'file' : 'files';
        showToast(
          `${verb} "${itemName}" (updated ${linkCount} ${linkLabel} in ${fileCount} ${fileLabel})`,
          'success',
          3500
        );
      } else {
        showToast(`${verb} "${itemName}"`);
      }

      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Could not ${verb === 'Moved' ? 'move' : 'rename'}: ${msg}`, 'error', 4000);
      return false;
    }
  };

  // Rename file or folder
  const handleRenameItem = async (oldPath: string, newPath: string): Promise<boolean> => {
    return handleMoveOrRenameItem(oldPath, newPath, 'Renamed');
  };

  // Move file or folder into target directory ('' for workspace root)
  const handleMoveItem = async (sourcePath: string, targetDirPath: string): Promise<boolean> => {
    const baseName = sourcePath.split('/').pop() || sourcePath;
    const newPath = targetDirPath ? `${targetDirPath}/${baseName}` : baseName;
    return handleMoveOrRenameItem(sourcePath, newPath, 'Moved');
  };

  // Delete file or folder (also closing any open tabs inside a deleted folder)
  const handleDeleteFile = async (path: string) => {
    if (!confirm(`Are you sure you want to delete ${path}?`)) return;
    try {
      await deleteFile(path);
      await loadWorkspace();
      setRecentFiles((prev) => removeRecentFilesByPrefix(prev, path));
      setClosedTabs((prev) => prev.filter((p) => p !== path && !p.startsWith(`${path}/`)));
      const cleanedBookmarks = removeBookmarksByPrefix(bookmarksRef.current, path);
      if (cleanedBookmarks.changed) {
        updateBookmarks(() => cleanedBookmarks.data);
      }

      const prefix = `${path}/`;
      const affected = tabsRef.current.filter((t) => t.path === path || t.path.startsWith(prefix));
      if (affected.length > 0) {
        const affectedIds = new Set(affected.map((t) => t.id));
        for (const t of affected) {
          openTabIdsRef.current.delete(t.id);
          delete tabViewStatesRef.current[t.id];
        }
        const remaining = tabsRef.current.filter((t) => !affectedIds.has(t.id));
        setTabs(remaining);
        if (activeTabId && affectedIds.has(activeTabId)) {
          setActiveTabId(remaining.length > 0 ? remaining[remaining.length - 1].id : null);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Error deleting "${path}": ${msg}`, 'error', 4000);
    }
  };

  // Open file via native OS dialog
  const handleNativeOpenFile = useCallback(async () => {
    try {
      const selectedPath = await openFileDialog('Open File');
      if (selectedPath) {
        const wsRoot = workspaceInfo?.workspace || '';
        const tabPath = resolveTabPath(selectedPath, wsRoot);
        handleOpenFile(tabPath);
      }
    } catch (err) {
      console.error('Failed to open file dialog', err);
    }
  }, [workspaceInfo?.workspace, resolveTabPath, handleOpenFile]);

  const activeTab = tabs.find((t) => t.id === activeTabId);
  const activeRevealCaps = useMemo(
    () => getRevealCapabilities(tree, activeTab?.path, activeTab?.id),
    [tree, activeTab?.path, activeTab?.id]
  );
  const hasWorkspace = Boolean(workspaceInfo?.workspace);

  const handleCreateOrOpenCalendarNote = useCallback(
    async (event: CalendarEvent) => {
      const targetPath = buildEventNotePath(
        event,
        editorSettings.calendarNoteFolder,
        editorSettings.calendarFilenamePattern,
        editorSettings.calendarTimeFormat
      );
      const noteContent = renderEventTemplate(
        event,
        editorSettings.calendarNoteTemplate,
        editorSettings.calendarTimeFormat
      );

      if (!hasWorkspace) {
        const draftName = targetPath.split('/').pop() || 'Event Note.md';
        const id = `untitled-${Date.now()}.md`;
        const newTab: TabItem = {
          id,
          path: id,
          name: draftName,
          content: noteContent,
          originalContent: '',
          isDirty: true,
        };
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(id);
        showToast(`Opened unsaved draft "${draftName}" (no workspace open)`);
        return;
      }

      try {
        const res = await ensureCalendarNote(targetPath, noteContent);
        if (res.created) {
          const updatedTree = await fetchWorkspaceTree();
          setTree(updatedTree);
          showToast(`Created "${res.path}"`);
        } else {
          showToast(`Opened existing note "${res.path}"`);
        }
        await handleOpenFile(res.path);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(`Could not create note: ${msg}`, 'error', 4000);
      }
    },
    [
      editorSettings.calendarNoteFolder,
      editorSettings.calendarFilenamePattern,
      editorSettings.calendarTimeFormat,
      editorSettings.calendarNoteTemplate,
      hasWorkspace,
      handleOpenFile,
      showToast,
    ]
  );

  const handleInsertCalendarEvent = useCallback(
    (event: CalendarEvent) => {
      if (!activeTab || isDiagramFile(activeTab.path)) {
        showToast('Open a Markdown note first to insert event info', 'error', 3000);
        return;
      }
      const snippet = renderEventSnippet(event, editorSettings.calendarTimeFormat);
      window.dispatchEvent(new CustomEvent('agy:insert-markdown', { detail: { markdown: snippet } }));
      showToast(`Inserted "${event.title}" into note`);
    },
    [activeTab, editorSettings.calendarTimeFormat, showToast]
  );

  const handleCopyCalendarEvent = useCallback(
    async (event: CalendarEvent) => {
      const snippet = renderEventSnippet(event, editorSettings.calendarTimeFormat);
      try {
        await navigator.clipboard.writeText(snippet);
        showToast(`Copied "${event.title}" as Markdown`);
      } catch {
        showToast('Could not copy to clipboard', 'error', 3000);
      }
    },
    [editorSettings.calendarTimeFormat, showToast]
  );

  const openWelcomeSetup = useCallback(async () => {
    const state = await fetchStartupState();
    setStartupState(state);
    setIsWelcomeSetupModal(true);
  }, []);

  const handleWelcomeSetupCompleted = useCallback(
    async (result: WorkspaceSetupResult) => {
      setIsWelcomeSetupModal(false);
      tabViewStatesRef.current = {};
      setTabs([]);
      setActiveTabId(null);
      await loadWorkspace();
      const refreshed = await fetchStartupState();
      setStartupState(refreshed);
      if (result.openFile) {
        await handleOpenFile(result.openFile);
      }
    },
    [loadWorkspace, handleOpenFile]
  );

  // Dynamic Window Title with Version v0.20.0
  useEffect(() => {
    const activeName = activeTab ? activeTab.name : '';
    const wsName = workspaceInfo?.workspace
      ? workspaceInfo.workspace.split(/[/\\]/).filter(Boolean).pop() || workspaceInfo.workspace
      : '';
    let title = 'AGY Markdown Editor v0.20.0';
    if (activeName && wsName) {
      title = `AGY Markdown Editor v0.20.0 — ${activeName} (${wsName})`;
    } else if (activeName) {
      title = `AGY Markdown Editor v0.20.0 — ${activeName}`;
    } else if (wsName) {
      title = `AGY Markdown Editor v0.20.0 — ${wsName}`;
    }
    setWindowTitle(title);
  }, [activeTab?.name, workspaceInfo?.workspace]);

  // Sync active tab Raw mode indicator when switching tabs or closing all tabs
  useEffect(() => {
    if (!activeTabId) {
      setActiveTabIsRawMode(false);
      setIsPrintModal(false);
      return;
    }
    setActiveTabIsRawMode(Boolean(tabViewStatesRef.current[activeTabId]?.isRawMode));
  }, [activeTabId]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (e.key === 'F1' && !mod && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        setIsShortcutsModal((open) => !open);
        return;
      }

      if (!mod && e.altKey && e.shiftKey) {
        if (key === 'e' || e.code === 'KeyE') {
          e.preventDefault();
          if (activeTab && activeRevealCaps.canRevealInExplorer) {
            handleRevealInExplorer(activeTab.path);
          }
          return;
        }
        if (key === 'r' || e.code === 'KeyR') {
          e.preventDefault();
          if (activeTab && activeRevealCaps.canRevealInFileManager) {
            void handleRevealInFileManager(activeTab.path);
          }
          return;
        }
        if (key === 'p' || e.code === 'KeyP') {
          e.preventDefault();
          if (activeTab && activeRevealCaps.canRevealInExplorer) {
            handleTogglePinNote(activeTab.path);
          }
          return;
        }
        if (key === 'b' || e.code === 'KeyB') {
          e.preventDefault();
          if (activeTab && activeRevealCaps.canRevealInExplorer) {
            handleOpenBookmarkModal({ path: activeTab.path, isDir: false });
          }
          return;
        }
      }

      if (!mod) return;

      const handleReloadActiveTab = () => {
        const currentId = activeTabIdRef.current;
        if (!currentId || currentId.startsWith('untitled-')) return;
        const currentTab = tabsRef.current.find((t) => t.id === currentId);
        if (!currentTab) return;
        void syncTabFromDisk(currentTab.path, { force: true, silentIfUnchanged: false });
      };

      // Copy & panel shortcuts (Ctrl+Alt+...)
      if (e.altKey && e.shiftKey && key === 'c') {
        e.preventDefault();
        if (activeTab) copyRelativePath(activeTab.path);
      } else if (e.altKey && !e.shiftKey && key === 'c') {
        e.preventDefault();
        if (activeTab) copyFullPath(activeTab.path);
      } else if (e.altKey && !e.shiftKey && key === 'n') {
        e.preventDefault();
        if (activeTab) copyFileName(activeTab.path);
      } else if (e.altKey && !e.shiftKey && key === 'o') {
        e.preventDefault();
        toggleOutline();
      } else if (e.altKey && !e.shiftKey && key === 'k') {
        e.preventDefault();
        setActiveSidebar((prev) => (prev === 'calendar' ? null : 'calendar'));
      } else if (e.altKey && !e.shiftKey && key === 'p') {
        e.preventDefault();
        setActiveSidebar((prev) => (prev === 'people' ? null : 'people'));
      } else if (e.altKey && !e.shiftKey && key === 't') {
        e.preventDefault();
        setActiveSidebar((prev) => (prev === 'tasks' ? null : 'tasks'));
      } else if (e.altKey && !e.shiftKey && key === 'b') {
        e.preventDefault();
        setActiveSidebar((prev) => (prev === 'bookmarks' ? null : 'bookmarks'));
      } else if (!e.altKey && e.shiftKey && key === 'r') {
        e.preventDefault();
        handleReloadActiveTab();
      } else if (!e.altKey && e.shiftKey && key === 's') {
        e.preventDefault();
        handleSaveAs();
      } else if (!e.altKey && !e.shiftKey && key === 's') {
        e.preventDefault();
        handleSaveFile();
      } else if (!e.altKey && e.shiftKey && key === 'p') {
        e.preventDefault();
        setIsQuickOpen(true);
      } else if (!e.altKey && !e.shiftKey && key === 'p') {
        e.preventDefault();
        if (activeTab) {
          setIsPrintModal(true);
        }
      } else if (!e.altKey && e.shiftKey && key === 'f') {
        e.preventDefault();
        setActiveSidebar((prev) => (prev === 'search' ? null : 'search'));
      } else if (!e.altKey && e.shiftKey && key === 'o') {
        e.preventDefault();
        setIsWorkspaceModal(true);
      } else if (!e.altKey && !e.shiftKey && key === 'o') {
        e.preventDefault();
        handleNativeOpenFile();
      } else if (!e.altKey && !e.shiftKey && e.key === ',') {
        e.preventDefault();
        openSettingsAt('general');
      } else if (!e.altKey && !e.shiftKey && key === 'n') {
        e.preventDefault();
        handleNewTab();
      } else if (!e.altKey && e.shiftKey && key === 't') {
        e.preventDefault();
        handleReopenClosedTab();
      } else if (!e.altKey && !e.shiftKey && key === 'w') {
        e.preventDefault();
        if (activeTabId) void handleCloseTab(activeTabId);
      } else if (!e.altKey && !e.shiftKey && key === 'q') {
        e.preventDefault();
        void handleQuitApp();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTabId, tabs, activeTab, activeRevealCaps, autoSave, toggleOutline, openSettingsAt, syncTabFromDisk, handleCloseTab, handleQuitApp, handleSaveFile, handleSaveAs, handleNativeOpenFile, handleNewTab, handleReopenClosedTab, handleRevealInExplorer, handleRevealInFileManager, handleTogglePinNote, handleOpenBookmarkModal, copyFileName, copyRelativePath, copyFullPath]);

  // Editor font-size zoom (Ctrl+Mousewheel & Ctrl++ / Ctrl+- / Ctrl+0)
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const targetEl = e.target instanceof Element ? e.target : null;
      if (targetEl?.closest('.excalidraw-host')) {
        return;
      }

      // Suppress native WebView2 / WebKitGTK page zoom across the app chrome
      e.preventDefault();

      if (document.querySelector('.fixed.inset-0')) {
        return;
      }
      if (!editorSettingsRef.current.fontSizeWheelZoom) {
        return;
      }
      if (!targetEl?.closest('[data-editor-zoom-surface="true"]')) {
        return;
      }

      const now = Date.now();
      if (now - wheelZoomLastTsRef.current > WHEEL_ZOOM_RESET_MS) {
        wheelZoomAccumRef.current = 0;
      }
      wheelZoomLastTsRef.current = now;

      const normalizedDeltaY = normalizeWheelDeltaY(e.deltaY, e.deltaMode);
      const { steps, nextAccumulated } = consumeWheelZoomDelta(
        wheelZoomAccumRef.current,
        normalizedDeltaY
      );
      wheelZoomAccumRef.current = nextAccumulated;

      if (steps !== 0) {
        applyFontSizeChange((cur) => stepEditorFontSize(cur, steps));
      }
    };

    const onFontKeyDown = (e: KeyboardEvent) => {
      const action = classifyFontSizeKeyEvent(e);
      if (!action) return;

      const targetEl = e.target instanceof Element ? e.target : null;
      const hasZoomSurface = Boolean(document.querySelector('[data-editor-zoom-surface="true"]'));
      const excalidrawActive =
        Boolean(targetEl?.closest('.excalidraw-host')) ||
        (Boolean(document.querySelector('.excalidraw-host')) && !hasZoomSurface);
      if (excalidrawActive) {
        return;
      }

      // Suppress native WebView page zoom even inside modals or when shortcuts are disabled
      e.preventDefault();

      if (document.querySelector('.fixed.inset-0')) {
        return;
      }
      if (!editorSettingsRef.current.fontSizeKeyboardZoom) {
        return;
      }
      if (!hasZoomSurface) {
        return;
      }

      if (action === 'increase') {
        applyFontSizeChange((cur) => stepEditorFontSize(cur, 1));
      } else if (action === 'decrease') {
        applyFontSizeChange((cur) => stepEditorFontSize(cur, -1));
      } else {
        applyFontSizeChange(() => DEFAULT_EDITOR_FONT_SIZE);
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onFontKeyDown);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onFontKeyDown);
    };
  }, [applyFontSizeChange]);

  return (
    <div
      className="flex flex-col h-full bg-workspace-bg text-workspace-text select-none"
      style={{ '--agy-editor-font-size': `${editorSettings.fontSize}px` } as React.CSSProperties}
    >
      {/* Top Application Bar */}
      <header className="h-10 bg-workspace-bg border-b border-workspace-border flex items-center justify-between gap-2 px-3 shrink-0 relative z-30">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 font-semibold text-xs tracking-wider text-workspace-text whitespace-nowrap shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block shrink-0" />
            <span className="hidden md:inline">AGY MD EDITOR</span>
            <span className="px-1.5 py-0.2 rounded bg-zinc-800 text-zinc-400 text-[10px] font-mono border border-zinc-700/60">
              v0.20.0
            </span>
          </div>

          <span className="text-zinc-600 shrink-0">|</span>

          {/* Menu Bar (File, Settings, Help) */}
          <div className="shrink-0">
            <MenuBar
              onNewFile={handleNewTab}
              onCloseTab={() => activeTabId && void handleCloseTab(activeTabId)}
              onOpenFile={handleNativeOpenFile}
              onQuickOpen={() => setIsQuickOpen(true)}
              onNewMermaidDiagram={handleNewMermaidTab}
              onNewExcalidrawDrawing={handleNewExcalidrawTab}
              recentFiles={recentFiles}
              onOpenRecent={handleOpenFile}
              onClearRecent={handleClearRecent}
              onReopenClosedTab={handleReopenClosedTab}
              canReopenClosedTab={closedTabs.length > 0}
              onSave={() => handleSaveFile()}
              onSaveAs={handleSaveAs}
              onReloadFile={
                activeTab && !activeTab.id.startsWith('untitled-')
                  ? () => void syncTabFromDisk(activeTab.path, { force: true, silentIfUnchanged: false })
                  : undefined
              }
              onPrint={() => activeTab && setIsPrintModal(true)}
              onOpenWorkspace={() => setIsWorkspaceModal(true)}
              onExit={() => void handleQuitApp()}
              onOpenSettings={() => openSettingsAt('general')}
              onOpenUserGuide={() => setIsUserGuideModal(true)}
              onOpenAbout={() => setIsAboutModal(true)}
              onOpenVersionHistory={() => setIsVersionHistoryModal(true)}
              onOpenKeyboardShortcuts={() => setIsShortcutsModal(true)}
              onCheckForUpdates={handleOpenUpdateModal}
              onOpenGitHubIssues={() => openURL('https://github.com/sasch/agy-md-editor/issues')}
              onCopyFileName={() => activeTab && copyFileName(activeTab.path)}
              onCopyRelativePath={() => activeTab && copyRelativePath(activeTab.path)}
              onCopyFullPath={() => activeTab && copyFullPath(activeTab.path)}
              onRevealInExplorer={() => activeTab && handleRevealInExplorer(activeTab.path)}
              onRevealInFileManager={() => activeTab && void handleRevealInFileManager(activeTab.path)}
              canRevealInExplorer={activeRevealCaps.canRevealInExplorer}
              canRevealInFileManager={activeRevealCaps.canRevealInFileManager}
              onTogglePinNote={() => activeTab && handleTogglePinNote(activeTab.path)}
              onBookmarkNote={() =>
                activeTab && handleOpenBookmarkModal({ path: activeTab.path, isDir: false })
              }
              canPinOrBookmark={activeRevealCaps.canRevealInExplorer}
              isActiveTabPinned={Boolean(activeTab && isPathPinned(bookmarks, activeTab.path))}
              isActiveTabBookmarked={Boolean(activeTab && isPathBookmarked(bookmarks, activeTab.path))}
              hasActiveTab={Boolean(activeTab)}
            />
          </div>

          <span className="text-zinc-600 shrink-0 hidden sm:inline">|</span>

          <button
            onClick={() => (hasWorkspace ? setIsWorkspaceModal(true) : void openWelcomeSetup())}
            title={hasWorkspace ? 'Switch Workspace Folder' : 'Set Up Your First Workspace'}
            className={`group hidden sm:flex items-center gap-1.5 px-2 py-1 rounded hover:bg-workspace-surface text-xs font-mono truncate min-w-0 max-w-[140px] lg:max-w-xs border transition-colors cursor-pointer whitespace-nowrap ${
              hasWorkspace
                ? 'text-zinc-300 border-transparent hover:border-zinc-700'
                : 'text-blue-300 bg-blue-500/10 border-blue-500/30 hover:bg-blue-500/20'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span className="truncate">
              {hasWorkspace
                ? workspaceInfo!.workspace.split(/[/\\]/).pop() || workspaceInfo!.workspace
                : 'Set Up Workspace'}
            </span>
            <ChevronDown className="w-3 h-3 text-zinc-500 group-hover:text-zinc-300 shrink-0" />
          </button>
        </div>

        {/* Global Quick Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          {updateInfo?.updateAvailable && (
            <button
              onClick={() => setIsUpdateModal(true)}
              title={`Version v${updateInfo.latestVersion} is available — click to review and install`}
              className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">Update v{updateInfo.latestVersion}</span>
            </button>
          )}
          <button
            onClick={toggleAutoSave}
            title={autoSave ? 'Auto-Save is ON (saves automatically when tab loses focus)' : 'Auto-Save is OFF'}
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              autoSave
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'
                : 'bg-zinc-800/60 text-zinc-400 border-zinc-700 hover:text-zinc-200'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${autoSave ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
            <span className="hidden xl:inline">Auto-Save:</span>
            <span className="hidden sm:inline">{autoSave ? 'ON' : 'OFF'}</span>
          </button>

          <button
            onClick={() => setIsQuickOpen(true)}
            title="Quick Open (Ctrl+Shift+P)"
            className="flex items-center gap-1.5 px-2 py-1 rounded bg-workspace-surface hover:bg-workspace-border text-xs text-zinc-400 hover:text-zinc-200 transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">Find File</span>
            <kbd className="hidden xl:inline px-1 py-0.2 rounded bg-zinc-800 text-[10px] text-zinc-400 border border-zinc-700">
              Ctrl+Shift+P
            </kbd>
          </button>

          {activeTab && !activeTab.id.startsWith('untitled-') && (
            <button
              onClick={() =>
                void syncTabFromDisk(activeTab.path, { force: true, silentIfUnchanged: false })
              }
              title={
                activeTab.hasExternalChange
                  ? 'File modified on disk — click to reload (Ctrl+Shift+R)'
                  : 'Reload Active File from Disk (Ctrl+Shift+R)'
              }
              className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                activeTab.hasExternalChange
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                  : 'bg-workspace-surface text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-workspace-border'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">Reload</span>
            </button>
          )}

          {activeTab && activeRevealCaps.canRevealInExplorer && (() => {
            const pinned = isPathPinned(bookmarks, activeTab.path);
            const groupCount = getGroupsForPath(bookmarks, activeTab.path).length;
            return (
              <>
                <button
                  onClick={() => handleTogglePinNote(activeTab.path)}
                  title={pinned ? 'Unpin Active Note (Shift+Alt+P)' : 'Pin Active Note (Shift+Alt+P)'}
                  className={`flex items-center justify-center p-1.5 rounded text-xs border transition-colors shrink-0 ${
                    pinned
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                      : 'bg-workspace-surface text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-workspace-border'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5 shrink-0" />
                </button>
                <button
                  onClick={() => handleOpenBookmarkModal({ path: activeTab.path, isDir: false })}
                  title={
                    groupCount > 0
                      ? `Edit Bookmarks (${groupCount} ${groupCount === 1 ? 'group' : 'groups'}) (Shift+Alt+B)`
                      : 'Bookmark to Group (Shift+Alt+B)'
                  }
                  className={`flex items-center gap-1 px-1.5 py-1.5 rounded text-xs border transition-colors shrink-0 ${
                    groupCount > 0
                      ? 'bg-blue-500/15 text-blue-300 border-blue-500/40 hover:bg-blue-500/25'
                      : 'bg-workspace-surface text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-workspace-border'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5 shrink-0" />
                  {groupCount > 0 && (
                    <span className="text-[10px] font-mono leading-none">{groupCount}</span>
                  )}
                </button>
              </>
            );
          })()}

          <button
            onClick={toggleOutline}
            title="Toggle Outline Sidebar (Ctrl+Alt+O)"
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              isOutlineOpen
                ? 'bg-blue-500/15 text-blue-300 border-blue-500/30 hover:bg-blue-500/25'
                : 'bg-workspace-surface text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-workspace-border'
            }`}
          >
            <ListTree className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">Outline</span>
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
            onClick={() => setActiveSidebar(activeSidebar === 'bookmarks' ? null : 'bookmarks')}
            title="Bookmarks & Pinned (Ctrl+Alt+B)"
            className={`p-2 rounded-lg transition-colors relative ${
              activeSidebar === 'bookmarks'
                ? 'bg-workspace-surface text-amber-400'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-workspace-surface'
            }`}
          >
            <Bookmark className="w-5 h-5" />
            {(bookmarks.pinned.length > 0 || bookmarks.groups.length > 0) && (
              <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-amber-400/80" />
            )}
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
            {gitStatus && gitStatus.isRepo && !gitStatus.clean && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-orange-500" />
            )}
          </button>

          <button
            onClick={() => setActiveSidebar(activeSidebar === 'calendar' ? null : 'calendar')}
            title="iCal Calendar (Ctrl+Alt+K)"
            className={`p-2 rounded-lg transition-colors relative ${
              activeSidebar === 'calendar'
                ? 'bg-workspace-surface text-sky-400'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-workspace-surface'
            }`}
          >
            <CalendarDays className="w-5 h-5" />
            {calendarStatuses.some((s) => s.error) && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500" />
            )}
          </button>

          <button
            onClick={() => setActiveSidebar(activeSidebar === 'people' ? null : 'people')}
            title="People & Mentions (Ctrl+Alt+P)"
            className={`p-2 rounded-lg transition-colors relative ${
              activeSidebar === 'people'
                ? 'bg-workspace-surface text-indigo-400'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-workspace-surface'
            }`}
          >
            <Users className="w-5 h-5" />
            {(peopleIndex?.totalOpenTasks ?? 0) > 0 && (
              <span
                title={`${peopleIndex?.totalOpenTasks} open tasks across people`}
                className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500"
              />
            )}
          </button>

          {(() => {
            const taskSummary = computeTaskSummary(
              tasksIndex?.tasks ?? [],
              getLocalTodayDateString()
            );
            const hasOverdue = taskSummary.overdue > 0;
            const hasOpen = taskSummary.open > 0;
            return (
              <button
                onClick={() => setActiveSidebar(activeSidebar === 'tasks' ? null : 'tasks')}
                title={
                  hasOverdue
                    ? `Tasks (Ctrl+Alt+T) — ${taskSummary.open} open, ${taskSummary.overdue} overdue`
                    : hasOpen
                    ? `Tasks (Ctrl+Alt+T) — ${taskSummary.open} open`
                    : 'Tasks (Ctrl+Alt+T)'
                }
                className={`p-2 rounded-lg transition-colors relative ${
                  activeSidebar === 'tasks'
                    ? 'bg-workspace-surface text-amber-400'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-workspace-surface'
                }`}
              >
                <CheckSquare className="w-5 h-5" />
                {hasOpen && (
                  <span
                    className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                      hasOverdue ? 'bg-rose-500' : 'bg-amber-500'
                    }`}
                  />
                )}
              </button>
            );
          })()}
        </nav>

        {/* Dynamic Resizable Left Sidebar Panel */}
        {activeSidebar && (
          <>
            <div
              style={{ width: `${leftSidebarWidth}px` }}
              className="h-full shrink-0 overflow-hidden"
            >
              {activeSidebar === 'explorer' && (
                <FileTree
                  root={tree}
                  workspaceRoot={workspaceInfo?.workspace}
                  activeFilePath={activeTab?.path}
                  recentFiles={recentFiles}
                  newNoteConfig={newNoteConfig}
                  onOpenFile={handleOpenFile}
                  onTogglePinRecent={handleTogglePinRecent}
                  onRemoveRecent={handleRemoveRecent}
                  onClearRecent={handleClearRecent}
                  onCreateFile={handleCreateFile}
                  onRenameItem={handleRenameItem}
                  onMoveItem={handleMoveItem}
                  onDeleteFile={handleDeleteFile}
                  onRefresh={loadWorkspace}
                  onCopyFileName={copyFileName}
                  onCopyRelativePath={copyRelativePath}
                  onCopyFullPath={copyFullPath}
                  onOpenExternal={handleOpenWithDefaultApp}
                  onRevealInFileManager={(p) => void handleRevealInFileManager(p)}
                  revealRequest={revealRequest}
                  onRevealHandled={handleRevealHandled}
                  isPathPinned={(p) => isPathPinned(bookmarks, p)}
                  isPathBookmarked={(p) => isPathBookmarked(bookmarks, p)}
                  onTogglePinNote={handleTogglePinNote}
                  onOpenBookmarkModal={handleOpenBookmarkModal}
                  onSetupWorkspace={() => void openWelcomeSetup()}
                />
              )}

              {activeSidebar === 'bookmarks' && (
                <BookmarksSidebar
                  key={workspaceInfo?.workspace || 'no-workspace'}
                  workspaceRoot={workspaceInfo?.workspace}
                  root={tree}
                  bookmarks={bookmarks}
                  activeFilePath={activeTab?.path}
                  canAddActiveNote={activeRevealCaps.canRevealInExplorer}
                  onSetupWorkspace={() => void openWelcomeSetup()}
                  onOpenFile={handleOpenFile}
                  onRevealInExplorer={handleRevealInExplorer}
                  onRevealFolderInExplorer={handleRevealFolderInExplorer}
                  onRevealInFileManager={(p) => void handleRevealInFileManager(p)}
                  onTogglePinNote={handleTogglePinNote}
                  onUpdatePinnedLabel={(path, label) =>
                    updateBookmarks((prev) => updatePinnedNoteLabel(prev, path, label))
                  }
                  onReorderPinned={(fromIndex, toIndex) =>
                    updateBookmarks((prev) => reorderPinnedNotes(prev, fromIndex, toIndex))
                  }
                  onCreateGroup={(name, color) => {
                    handleCreateBookmarkGroup(name, color);
                    showToast(`Created bookmark group "${name}"`);
                  }}
                  onUpdateGroup={(groupId, patch) =>
                    updateBookmarks((prev) => updateBookmarkGroup(prev, groupId, patch))
                  }
                  onDeleteGroup={(groupId) => {
                    const name = bookmarksRef.current.groups.find((g) => g.id === groupId)?.name;
                    updateBookmarks((prev) => deleteBookmarkGroup(prev, groupId));
                    if (name) showToast(`Deleted group "${name}"`);
                  }}
                  onReorderGroups={(fromIndex, toIndex) =>
                    updateBookmarks((prev) => reorderBookmarkGroups(prev, fromIndex, toIndex))
                  }
                  onAddActiveNoteToGroup={(groupId) => {
                    if (!activeTab || !activeRevealCaps.canRevealInExplorer) return;
                    updateBookmarks((prev) =>
                      addItemToBookmarkGroup(prev, groupId, {
                        path: activeTab.path,
                        isDir: false,
                      })
                    );
                    showToast(`Bookmarked "${activeTab.name}"`);
                  }}
                  onRemoveItemFromGroup={(groupId, path) =>
                    updateBookmarks((prev) => removeItemFromBookmarkGroup(prev, groupId, path))
                  }
                  onUpdateItemLabel={(groupId, path, label) =>
                    updateBookmarks((prev) => updateBookmarkItemLabel(prev, groupId, path, label))
                  }
                  onReorderGroupItems={(groupId, fromIndex, toIndex) =>
                    updateBookmarks((prev) =>
                      reorderBookmarkGroupItems(prev, groupId, fromIndex, toIndex)
                    )
                  }
                  onMoveItemBetweenGroups={(fromGroupId, toGroupId, path, targetIndex) =>
                    updateBookmarks((prev) =>
                      moveBookmarkItemBetweenGroups(prev, fromGroupId, toGroupId, path, targetIndex)
                    )
                  }
                  onOpenAllInGroup={(group) => void handleOpenAllInGroup(group)}
                  onOpenBookmarkModal={handleOpenBookmarkModal}
                  onMissingClick={(path) => {
                    const name = path.split('/').pop() || path;
                    showToast(`"${name}" is missing from the workspace`, 'error', 2800);
                  }}
                />
              )}

              {activeSidebar === 'search' && (
                <GlobalSearchPanel
                  hasWorkspace={hasWorkspace}
                  onSetupWorkspace={() => void openWelcomeSetup()}
                  onOpenFile={handleOpenFile}
                  onClose={() => setActiveSidebar(null)}
                />
              )}

              {activeSidebar === 'git' && (
                <GitSidebar
                  hasWorkspace={hasWorkspace}
                  onSetupWorkspace={() => void openWelcomeSetup()}
                  status={gitStatus}
                  onRefresh={loadWorkspace}
                  onClose={() => setActiveSidebar(null)}
                />
              )}

              {activeSidebar === 'calendar' && (
                <CalendarSidebar
                  sources={calendarSources}
                  events={calendarEvents}
                  statuses={calendarStatuses}
                  isSyncing={isCalendarSyncing}
                  lastSyncedAt={calendarLastSyncedAt}
                  weekStartsOn={editorSettings.calendarWeekStartsOn}
                  timeFormat={editorSettings.calendarTimeFormat}
                  showDeclinedEvents={editorSettings.calendarShowDeclined}
                  showDatedNotes={editorSettings.calendarShowDatedNotes}
                  showTasks={editorSettings.calendarShowTasks}
                  tasks={tasksIndex?.tasks ?? []}
                  noteDateFormat={editorSettings.calendarNoteDateFormat}
                  noteFolder={editorSettings.calendarNoteFolder}
                  filenamePattern={editorSettings.calendarFilenamePattern}
                  workspaceTree={tree}
                  activeFilePath={activeTab?.path}
                  hasActiveMarkdownTab={Boolean(activeTab && !isDiagramFile(activeTab.path))}
                  onRefresh={() => void runCalendarSync(true)}
                  onToggleSource={(id) => void handleToggleCalendarSource(id)}
                  onToggleDatedNotes={toggleCalendarDatedNotes}
                  onToggleShowTasks={toggleCalendarTasks}
                  onToggleTask={handleTogglePersonTask}
                  onUpdateTaskDueDate={handleUpdateTaskDueDate}
                  onOpenFile={handleOpenFile}
                  onOpenCalendarSettings={() => openSettingsAt('calendar')}
                  onCreateOrOpenNote={(ev) => void handleCreateOrOpenCalendarNote(ev)}
                  onInsertEventIntoNote={handleInsertCalendarEvent}
                  onCopyEventMarkdown={(ev) => void handleCopyCalendarEvent(ev)}
                  onOpenMeetingLink={(url) => void openURL(url)}
                  onVisibleMonthChange={handleCalendarMonthChange}
                  onClose={() => setActiveSidebar(null)}
                />
              )}

              {activeSidebar === 'people' && (
                <PeopleSidebar
                  hasWorkspace={hasWorkspace}
                  onSetupWorkspace={() => void openWelcomeSetup()}
                  peopleIndex={peopleIndex}
                  peopleFolder={peopleFolder}
                  loading={isPeopleLoading}
                  refreshNonce={peopleRefreshNonce}
                  selectedPersonPath={selectedPersonPath}
                  hasActiveTab={Boolean(activeTab && !isDiagramFile(activeTab.path))}
                  onSelectPerson={setSelectedPersonPath}
                  onRefresh={() => void refreshPeopleIndex()}
                  onOpenCreatePerson={() =>
                    setPersonFormState({ isOpen: true, mode: 'create', initialName: '' })
                  }
                  onOpenEditPerson={(person) =>
                    setPersonFormState({ isOpen: true, mode: 'edit', person })
                  }
                  onOpenGraph={(focusPath) => {
                    setGraphFocusPersonPath(focusPath || null);
                    setIsPeopleGraphOpen(true);
                  }}
                  onOpenPeopleSettings={() => openSettingsAt('people')}
                  onOpenFile={handleOpenFile}
                  onInsertPersonMention={handleInsertPersonMention}
                  onToggleTask={handleTogglePersonTask}
                  onClose={() => setActiveSidebar(null)}
                />
              )}

              {activeSidebar === 'tasks' && (
                <TasksSidebar
                  hasWorkspace={hasWorkspace}
                  onSetupWorkspace={() => void openWelcomeSetup()}
                  tasksIndex={tasksIndex}
                  excludedFolders={tasksExcludedFolders}
                  loading={isTasksLoading}
                  activeNotePath={
                    activeTab && !activeTab.id.startsWith('untitled-') && !isDiagramFile(activeTab.path)
                      ? activeTab.path
                      : null
                  }
                  weekStartsOn={editorSettings.calendarWeekStartsOn}
                  onRefresh={() => void refreshTasksIndex()}
                  onOpenTasksSettings={() => openSettingsAt('tasks')}
                  onOpenFile={handleOpenFile}
                  onToggleTask={handleTogglePersonTask}
                  onUpdateTaskDueDate={handleUpdateTaskDueDate}
                  onOpenPersonInSidebar={handleInspectPerson}
                  onClose={() => setActiveSidebar(null)}
                />
              )}
            </div>
            <ResizeHandle
              side="left"
              onResize={handleResizeLeftSidebar}
              onReset={handleResetLeftSidebar}
            />
          </>
        )}

        {/* Center Editor Container */}
        <div className="flex-1 flex flex-col min-w-0 bg-workspace-bg">
          {/* Tab Bar */}
          <TabBar
            tabs={tabs}
            activeTabId={activeTabId}
            onSelectTab={handleSelectTab}
            onCloseTab={handleCloseTab}
            onCloseOtherTabs={handleCloseOtherTabs}
            onNewTab={handleNewTab}
            onCopyFileName={copyFileName}
            onCopyRelativePath={copyRelativePath}
            onCopyFullPath={copyFullPath}
            canRevealInExplorer={(tab) => getRevealCapabilities(tree, tab.path, tab.id).canRevealInExplorer}
            canRevealInFileManager={(tab) => getRevealCapabilities(tree, tab.path, tab.id).canRevealInFileManager}
            onRevealInExplorer={(tab) => handleRevealInExplorer(tab.path)}
            onRevealInFileManager={(tab) => void handleRevealInFileManager(tab.path)}
            canPinOrBookmark={(tab) => isWorkspaceBookmarkablePath(tree, tab.path, tab.id)}
            isTabPinned={(tab) => isPathPinned(bookmarks, tab.path)}
            isTabBookmarked={(tab) => isPathBookmarked(bookmarks, tab.path)}
            onTogglePinTab={(tab) => handleTogglePinNote(tab.path)}
            onBookmarkTab={(tab) => handleOpenBookmarkModal({ path: tab.path, isDir: false })}
          />

          {/* External Disk Change Conflict Banner (when active tab has unsaved edits) */}
          {activeTab?.hasExternalChange && (
            <div className="px-3 py-1.5 bg-amber-500/15 border-b border-amber-500/30 flex items-center justify-between gap-3 text-xs text-amber-200 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">
                  <strong className="font-semibold">{activeTab.name}</strong> was modified on disk while you have unsaved edits.
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    void syncTabFromDisk(activeTab.path, {
                      force: true,
                      skipConfirm: true,
                      silentIfUnchanged: false,
                    })
                  }
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-medium text-[11px] transition-colors"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Reload from Disk</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTabs((prev) =>
                      prev.map((t) =>
                        t.id === activeTab.id ? { ...t, hasExternalChange: false } : t
                      )
                    )
                  }
                  className="px-2 py-1 rounded bg-zinc-800/80 hover:bg-zinc-700 text-zinc-200 text-[11px] transition-colors"
                >
                  Keep My Edits
                </button>
              </div>
            </div>
          )}

          {/* Active Tab View */}
          {activeTab ? (
            (() => {
              const fileKind = getFileKind(activeTab.path);
              if (fileKind === 'mermaid') {
                return (
                  <div className="flex-1 min-h-0">
                    <MermaidEditor
                      key={activeTab.id}
                      content={activeTab.content}
                      filePath={activeTab.path}
                      isDirty={activeTab.isDirty}
                      autoSave={autoSave}
                      autoSaveMode={editorSettings.autoSaveMode}
                      showLineNumbers={editorSettings.lineNumbers}
                      wordWrap={editorSettings.wordWrap}
                      fontSize={editorSettings.fontSize}
                      onContentChange={handleContentChange}
                      onSave={(customContent) => handleSaveFile(activeTab.id, customContent)}
                      onToast={showToast}
                    />
                  </div>
                );
              }
              if (fileKind === 'excalidraw') {
                return (
                  <div className="flex-1 min-h-0">
                    <ExcalidrawEditor
                      key={activeTab.id}
                      content={activeTab.content}
                      filePath={activeTab.path}
                      isDirty={activeTab.isDirty}
                      autoSave={autoSave}
                      autoSaveMode={editorSettings.autoSaveMode}
                      showLineNumbers={editorSettings.lineNumbers}
                      wordWrap={editorSettings.wordWrap}
                      fontSize={editorSettings.fontSize}
                      onContentChange={handleContentChange}
                      onSave={(customContent) => handleSaveFile(activeTab.id, customContent)}
                      onToast={showToast}
                    />
                  </div>
                );
              }
              return (
                <div className="flex-1 min-h-0">
                  <WysiwygEditor
                    key={activeTab.id}
                    content={activeTab.content}
                    filePath={activeTab.path}
                    isDirty={activeTab.isDirty}
                    workspaceTree={tree}
                    workspacePath={workspaceInfo?.workspace || ''}
                    autoSave={autoSave}
                    autoSaveMode={editorSettings.autoSaveMode}
                    cursorLine={activeTab.cursorLine}
                    cursorLineNonce={activeTab.cursorLineNonce}
                    spellcheckMode={editorSettings.spellcheckMode}
                    smartTypography={editorSettings.smartTypography}
                    showLineNumbers={editorSettings.lineNumbers}
                    wordWrap={editorSettings.wordWrap}
                    fontSize={editorSettings.fontSize}
                    showOutline={isOutlineOpen}
                    onCloseOutline={() => setOutlineOpen(false)}
                    outlineWidth={outlineWidth}
                    onResizeOutline={handleResizeOutline}
                    onResetOutlineWidth={handleResetOutline}
                    initialViewState={tabViewStatesRef.current[activeTab.id]}
                    onSaveViewState={(state) => {
                      if (openTabIdsRef.current.has(activeTab.id)) {
                        tabViewStatesRef.current[activeTab.id] = state;
                      }
                    }}
                    onRawModeChange={(isRaw) => setActiveTabIsRawMode(isRaw)}
                    onOpenFile={handleOpenFile}
                    onOpenExternal={handleOpenWithDefaultApp}
                    canRevealInExplorer={activeRevealCaps.canRevealInExplorer}
                    canRevealInFileManager={activeRevealCaps.canRevealInFileManager}
                    onRevealInExplorer={() => handleRevealInExplorer(activeTab.path)}
                    onRevealInFileManager={() => void handleRevealInFileManager(activeTab.path)}
                    canPinOrBookmark={activeRevealCaps.canRevealInExplorer}
                    isPinned={isPathPinned(bookmarks, activeTab.path)}
                    isBookmarked={isPathBookmarked(bookmarks, activeTab.path)}
                    onTogglePinNote={() => handleTogglePinNote(activeTab.path)}
                    onBookmarkNote={() =>
                      handleOpenBookmarkModal({ path: activeTab.path, isDir: false })
                    }
                    onContentChange={handleContentChange}
                    onSave={(customContent) => handleSaveFile(activeTab.id, customContent)}
                    people={peopleIndex?.people ?? []}
                    peopleFolder={peopleFolder}
                    personClickBehavior={editorSettings.personClickBehavior}
                    onInspectPerson={handleInspectPerson}
                    onQuickCreatePerson={handleQuickCreatePerson}
                    onRequestCreatePersonModal={(initialName, onCreated) => {
                      setPersonFormState({
                        isOpen: true,
                        mode: 'create',
                        initialName,
                        onCreated,
                      });
                    }}
                  />
                </div>
              );
            })()
          ) : !hasWorkspace ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-zinc-500 select-none">
              <FolderOpen className="w-12 h-12 stroke-[1.2] text-blue-400/80 mb-3" />
              <h2 className="text-sm font-medium text-zinc-200 mb-1">
                No Workspace Open
              </h2>
              <p className="text-xs text-zinc-400 max-w-sm mb-5 leading-relaxed">
                Choose an existing notes folder, create a new workspace, or clone a Git repository to get started.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  onClick={() => void openWelcomeSetup()}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-500 transition-colors shadow-lg shadow-blue-900/20 cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Set Up Workspace</span>
                </button>
                <button
                  onClick={() => void handleNativeOpenFile()}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium border border-zinc-700 transition-colors cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-zinc-400" />
                  <span>Open File...</span>
                </button>
              </div>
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
                  Ctrl+Shift+P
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
      </div>

      {/* Modals */}
      <QuickOpenModal
        isOpen={isQuickOpen}
        onClose={() => setIsQuickOpen(false)}
        root={tree}
        recentFiles={recentFiles}
        bookmarks={bookmarks}
        onOpenFile={handleOpenFile}
      />

      <BookmarkItemModal
        isOpen={bookmarkModalTarget !== null}
        target={bookmarkModalTarget}
        bookmarks={bookmarks}
        onClose={() => setBookmarkModalTarget(null)}
        onSave={handleSaveBookmarkMemberships}
        onCreateGroup={handleCreateBookmarkGroup}
      />

      <WorkspaceModal
        isOpen={isWorkspaceModal}
        currentWorkspace={workspaceInfo?.workspace}
        onClose={() => setIsWorkspaceModal(false)}
        onBeforeSwitch={() => confirmOrSaveDirtyTabs(tabsRef.current, 'switching workspaces')}
        onSwitched={() => {
          tabViewStatesRef.current = {};
          setTabs([]);
          setActiveTabId(null);
          setSelectedPersonPath(null);
          setPeopleIndex(null);
          const emptyBm = createEmptyBookmarksData();
          bookmarksRef.current = emptyBm;
          setBookmarks(emptyBm);
          setBookmarksLoadedWorkspace(null);
          loadWorkspace();
        }}
      />

      <WelcomeSetupModal
        isOpen={isWelcomeSetupModal}
        defaultBrowseDir={startupState?.defaultBrowseDir || ''}
        missingLastWorkspace={startupState?.missingLastWorkspace || ''}
        validRecent={startupState?.validRecent || []}
        onClose={() => setIsWelcomeSetupModal(false)}
        onOpenUserGuide={() => {
          setIsWelcomeSetupModal(false);
          setIsUserGuideModal(true);
        }}
        onCompleted={(res) => void handleWelcomeSetupCompleted(res)}
      />

      <UserGuideModal
        isOpen={isUserGuideModal}
        onClose={() => setIsUserGuideModal(false)}
        onOpenShortcuts={() => setIsShortcutsModal(true)}
        onOpenSettings={() => openSettingsAt('general')}
        onOpenWorkspace={() => (hasWorkspace ? setIsWorkspaceModal(true) : void openWelcomeSetup())}
      />

      <SettingsModal
        isOpen={isSettingsModal}
        initialTab={settingsInitialTab}
        workspacePath={workspaceInfo?.workspace || ''}
        workspaceTree={tree}
        calendarSources={calendarSources}
        onSaveCalendarSources={handleSaveCalendarSources}
        onClose={() => setIsSettingsModal(false)}
        onSettingsChanged={(newSettings) => {
          setEditorSettings(newSettings);
        }}
      />

      <AboutModal
        isOpen={isAboutModal}
        onClose={() => setIsAboutModal(false)}
      />

      <VersionHistoryModal
        isOpen={isVersionHistoryModal}
        onClose={() => setIsVersionHistoryModal(false)}
      />

      <KeyboardShortcutsModal
        isOpen={isShortcutsModal}
        onClose={() => setIsShortcutsModal(false)}
      />

      <UpdateModal
        isOpen={isUpdateModal}
        onClose={() => setIsUpdateModal(false)}
        updateInfo={updateInfo}
        isChecking={isCheckingUpdate}
        error={updateError}
        onRecheck={() => runUpdateCheck(false)}
        onBeforeInstall={handleSaveAllDirtyTabs}
      />

      <PrintPreviewModal
        isOpen={isPrintModal && Boolean(activeTab)}
        onClose={() => setIsPrintModal(false)}
        filePath={activeTab?.path ?? ''}
        content={activeTab?.content ?? ''}
        isRawMode={activeTabIsRawMode}
        workspaceTree={tree}
      />

      <PersonFormModal
        isOpen={personFormState.isOpen}
        mode={personFormState.mode}
        initialName={personFormState.initialName}
        person={personFormState.person}
        peopleFolder={peopleFolder}
        onClose={() => setPersonFormState((prev) => ({ ...prev, isOpen: false }))}
        onSubmit={handleSubmitPersonForm}
      />

      <PeopleGraphModal
        isOpen={isPeopleGraphOpen}
        peopleIndex={peopleIndex}
        focusPersonPath={graphFocusPersonPath}
        onClose={() => setIsPeopleGraphOpen(false)}
        onInspectPerson={handleInspectPerson}
        onOpenFile={handleOpenFile}
      />

      <FontSizeHud fontSize={fontSizeHud} />
      <Toast message={toast?.message ?? null} variant={toast?.variant} />
    </div>
  );
}

export default App;
