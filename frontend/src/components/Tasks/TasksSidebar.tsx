import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Square,
  Search,
  RefreshCw,
  Settings,
  X,
  SlidersHorizontal,
  ArrowUpNarrowWide,
  ArrowDownWideNarrow,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  Calendar,
  CalendarPlus,
  Flag,
  User,
  Hash,
  CornerDownRight,
  AlertCircle,
  Clock,
  FolderX,
} from 'lucide-react';
import {
  TaskDueFilter,
  TaskGroupBy,
  TaskItem,
  TaskPriorityFilter,
  TaskSortBy,
  TaskSortDir,
  TaskStatusFilter,
  TasksIndex,
} from '../../types/tasks';
import { CalendarWeekStart } from '../../types/calendar';
import { DueDatePickerPopover } from './DueDatePickerPopover';
import {
  DEFAULT_TASK_FILTERS,
  PRIORITY_META,
  TaskFilterState,
  classifyDueBucket,
  computeTaskSummary,
  filterTasks,
  formatDueDateLabel,
  getDefaultSortDir,
  getLocalTodayDateString,
  groupTasks,
} from '../../utils/tasksUtils';
import { getDeterministicColor } from '../../utils/peopleUtils';

const PREFS_STORAGE_KEY = 'agy_tasks_sidebar_prefs';

interface PersistedTasksPrefs {
  groupBy: TaskGroupBy;
  sortBy: TaskSortBy;
  sortDir: TaskSortDir;
  status: TaskStatusFilter;
}

function loadTasksPrefs(): PersistedTasksPrefs {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const validGroups: TaskGroupBy[] = ['note', 'due', 'priority', 'person', 'folder', 'none'];
      const validSorts: TaskSortBy[] = ['modified', 'due', 'priority', 'note', 'text'];
      const validDirs: TaskSortDir[] = ['asc', 'desc'];
      const validStatuses: TaskStatusFilter[] = ['open', 'done', 'all'];
      return {
        groupBy: validGroups.includes(parsed.groupBy) ? parsed.groupBy : 'note',
        sortBy: validSorts.includes(parsed.sortBy) ? parsed.sortBy : 'modified',
        sortDir: validDirs.includes(parsed.sortDir) ? parsed.sortDir : 'desc',
        status: validStatuses.includes(parsed.status) ? parsed.status : 'open',
      };
    }
  } catch {
    // ignore corrupted localStorage
  }
  return {
    groupBy: 'note',
    sortBy: 'modified',
    sortDir: 'desc',
    status: 'open',
  };
}

function saveTasksPrefs(prefs: PersistedTasksPrefs) {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

interface TasksSidebarProps {
  hasWorkspace: boolean;
  onSetupWorkspace?: () => void;
  tasksIndex: TasksIndex | null;
  excludedFolders: string[];
  loading: boolean;
  activeNotePath: string | null;
  weekStartsOn?: CalendarWeekStart;
  onRefresh: () => void;
  onOpenTasksSettings: () => void;
  onOpenFile: (path: string, line?: number) => void;
  onToggleTask: (notePath: string, lineNumber: number) => Promise<void>;
  onUpdateTaskDueDate?: (notePath: string, lineNumber: number, dueDate: string) => Promise<void>;
  onOpenPersonInSidebar: (personPath: string) => void;
  onClose: () => void;
}

export const TasksSidebar: React.FC<TasksSidebarProps> = ({
  hasWorkspace,
  onSetupWorkspace,
  tasksIndex,
  excludedFolders,
  loading,
  activeNotePath,
  weekStartsOn = 'monday',
  onRefresh,
  onOpenTasksSettings,
  onOpenFile,
  onToggleTask,
  onUpdateTaskDueDate,
  onOpenPersonInSidebar,
  onClose,
}) => {
  const initialPrefs = useMemo(() => loadTasksPrefs(), []);

  const [groupBy, setGroupBy] = useState<TaskGroupBy>(initialPrefs.groupBy);
  const [sortBy, setSortBy] = useState<TaskSortBy>(initialPrefs.sortBy);
  const [sortDir, setSortDir] = useState<TaskSortDir>(initialPrefs.sortDir);
  const [filters, setFilters] = useState<TaskFilterState>({
    ...DEFAULT_TASK_FILTERS,
    status: initialPrefs.status,
  });
  const [showFilterDrawer, setShowFilterDrawer] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [updatingDueKey, setUpdatingDueKey] = useState<string | null>(null);
  const [duePickerTarget, setDuePickerTarget] = useState<{
    task: TaskItem;
    anchorEl: HTMLElement;
  } | null>(null);
  const [todayStr, setTodayStr] = useState<string>(() => getLocalTodayDateString());

  // Refresh local date boundary periodically so Today/Overdue stay accurate past midnight
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = getLocalTodayDateString();
      setTodayStr((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Persist user view preferences
  useEffect(() => {
    saveTasksPrefs({
      groupBy,
      sortBy,
      sortDir,
      status: filters.status,
    });
  }, [groupBy, sortBy, sortDir, filters.status]);

  // If active note closes while Current Note filter is enabled, gracefully turn it off
  useEffect(() => {
    if (!activeNotePath && filters.currentNoteOnly) {
      setFilters((prev) => ({ ...prev, currentNoteOnly: false }));
    }
  }, [activeNotePath, filters.currentNoteOnly]);

  const allTasks = tasksIndex?.tasks ?? [];

  const summary = useMemo(
    () => computeTaskSummary(allTasks, todayStr),
    [allTasks, todayStr]
  );

  // Collect unique people, tags, and folders across all tasks for filter dropdowns
  const availablePeople = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of allTasks) {
      for (const p of t.people) {
        if (!map.has(p.path)) map.set(p.path, p.name);
      }
    }
    return Array.from(map.entries())
      .map(([path, name]) => ({ path, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allTasks]);

  const availableTags = useMemo(() => {
    if (tasksIndex?.tags && tasksIndex.tags.length > 0) return tasksIndex.tags;
    const set = new Set<string>();
    for (const t of allTasks) {
      for (const tag of t.tags) set.add(tag);
    }
    return Array.from(set).sort();
  }, [tasksIndex?.tags, allTasks]);

  const availableFolders = useMemo(() => {
    if (tasksIndex?.folders && tasksIndex.folders.length > 0) return tasksIndex.folders;
    const set = new Set<string>();
    for (const t of allTasks) {
      if (t.folder) set.add(t.folder);
    }
    return Array.from(set).sort();
  }, [tasksIndex?.folders, allTasks]);

  const filteredTasks = useMemo(
    () => filterTasks(allTasks, filters, todayStr, activeNotePath),
    [allTasks, filters, todayStr, activeNotePath]
  );

  const groups = useMemo(
    () => groupTasks(filteredTasks, groupBy, sortBy, sortDir, todayStr),
    [filteredTasks, groupBy, sortBy, sortDir, todayStr]
  );

  const activeAdvancedFilterCount = useMemo(() => {
    let n = 0;
    if (filters.due !== 'all') n++;
    if (filters.priority !== 'all') n++;
    if (filters.personPath) n++;
    if (filters.tag) n++;
    if (filters.folder) n++;
    return n;
  }, [filters]);

  const hasAnyActiveFilter =
    activeAdvancedFilterCount > 0 || filters.currentNoteOnly || filters.query.trim() !== '';

  const showNestedIndent =
    groupBy === 'note' && (sortBy === 'modified' || sortBy === 'note');

  const handleSortByChange = (nextSort: TaskSortBy) => {
    setSortBy(nextSort);
    setSortDir(getDefaultSortDir(nextSort));
  };

  const handleToggleTaskClick = async (task: TaskItem) => {
    const key = task.id;
    if (togglingKey === key) return;
    setTogglingKey(key);
    try {
      await onToggleTask(task.notePath, task.lineNumber);
    } finally {
      setTogglingKey(null);
    }
  };

  const handleOpenDuePicker = (task: TaskItem, e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    if (!onUpdateTaskDueDate) return;
    const anchorEl = e.currentTarget;
    setDuePickerTarget((prev) =>
      prev && prev.task.id === task.id ? null : { task, anchorEl }
    );
  };

  const handleSelectDueDate = async (nextDueDate: string) => {
    if (!duePickerTarget || !onUpdateTaskDueDate) return;
    const { task } = duePickerTarget;
    if (nextDueDate === task.dueDate) return;
    if (updatingDueKey === task.id) return;
    setUpdatingDueKey(task.id);
    try {
      await onUpdateTaskDueDate(task.notePath, task.lineNumber, nextDueDate);
    } finally {
      setUpdatingDueKey(null);
    }
  };

  const handleClearFilters = () => {
    setFilters((prev) => ({
      ...DEFAULT_TASK_FILTERS,
      status: prev.status,
    }));
  };

  const toggleGroupCollapse = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const selectedPersonName = useMemo(() => {
    if (!filters.personPath) return '';
    if (filters.personPath === '__unassigned__') return 'Unassigned';
    return availablePeople.find((p) => p.path === filters.personPath)?.name || filters.personPath;
  }, [filters.personPath, availablePeople]);

  const dueFilterLabel = (due: TaskDueFilter): string => {
    switch (due) {
      case 'overdue':
        return 'Overdue';
      case 'today':
        return 'Due Today';
      case 'week':
        return 'Next 7 Days';
      case 'has_date':
        return 'Has Due Date';
      case 'no_date':
        return 'No Due Date';
      default:
        return '';
    }
  };

  const priorityFilterLabel = (p: TaskPriorityFilter): string => {
    if (p === 'none') return 'No Priority';
    if (p === 'all') return '';
    return PRIORITY_META[p].label;
  };

  return (
    <div className="flex flex-col h-full bg-workspace-bg border-r border-workspace-border select-none w-full">
      {/* Sidebar Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-workspace-border shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <CheckSquare className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-xs font-semibold tracking-wider uppercase text-workspace-muted truncate">
            Tasks
          </span>
          {summary.total > 0 && (
            <span
              title={`${summary.open} open of ${summary.total} total tasks`}
              className="text-[10px] px-1.5 py-0.2 rounded-full bg-zinc-800 text-zinc-400 font-mono"
            >
              {filteredTasks.length !== summary.open || filters.status !== 'open'
                ? `${filteredTasks.length}/${summary.total}`
                : summary.open}
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {hasWorkspace && (
            <>
              <button
                type="button"
                onClick={onRefresh}
                title="Refresh Tasks Index"
                className="p-1 rounded text-zinc-400 hover:text-zinc-200 hover:bg-workspace-surface transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onOpenTasksSettings}
                title={
                  excludedFolders.length > 0
                    ? `Tasks Settings (${excludedFolders.length} excluded folder${excludedFolders.length === 1 ? '' : 's'})`
                    : 'Tasks Settings (Excluded Folders)'
                }
                className="p-1 rounded text-zinc-400 hover:text-zinc-200 hover:bg-workspace-surface transition-colors"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close Sidebar"
            className="p-1 rounded text-zinc-500 hover:text-zinc-300 hover:bg-workspace-surface transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!hasWorkspace ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-5 gap-3">
          <CheckSquare className="w-8 h-8 text-zinc-600 stroke-[1.4]" />
          <div className="space-y-1">
            <div className="text-xs font-medium text-zinc-300">No Workspace Open</div>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Open a workspace folder to aggregate Markdown tasks, due dates, priorities, tags, and @-mentions across your notes.
            </p>
          </div>
          {onSetupWorkspace && (
            <button
              type="button"
              onClick={onSetupWorkspace}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Set Up Workspace
            </button>
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Compact Clickable Summary Strip */}
          <div className="grid grid-cols-4 gap-1 px-2.5 py-2 border-b border-workspace-border bg-workspace-surface/25 shrink-0">
            <button
              type="button"
              onClick={() =>
                setFilters((prev) => ({ ...prev, status: 'open', due: 'all' }))
              }
              title="Show all open tasks"
              className={`flex flex-col items-center py-1 px-1 rounded-md border transition-colors ${
                filters.status === 'open' && filters.due === 'all'
                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                  : 'bg-workspace-surface/40 border-workspace-border/70 text-zinc-400 hover:text-zinc-200 hover:bg-workspace-surface'
              }`}
            >
              <span className="text-xs font-semibold font-mono leading-none">
                {summary.open}
              </span>
              <span className="text-[9px] uppercase tracking-wide mt-0.5 opacity-80">
                Open
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setFilters((prev) => ({
                  ...prev,
                  status: 'open',
                  due: prev.due === 'overdue' ? 'all' : 'overdue',
                }))
              }
              title="Filter overdue open tasks"
              className={`flex flex-col items-center py-1 px-1 rounded-md border transition-colors ${
                filters.due === 'overdue'
                  ? 'bg-rose-500/20 border-rose-500/45 text-rose-300'
                  : summary.overdue > 0
                  ? 'bg-rose-500/10 border-rose-500/25 text-rose-300 hover:bg-rose-500/15'
                  : 'bg-workspace-surface/40 border-workspace-border/70 text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <span className="text-xs font-semibold font-mono leading-none">
                {summary.overdue}
              </span>
              <span className="text-[9px] uppercase tracking-wide mt-0.5 opacity-80">
                Overdue
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setFilters((prev) => ({
                  ...prev,
                  status: 'open',
                  due: prev.due === 'today' ? 'all' : 'today',
                }))
              }
              title="Filter open tasks due today"
              className={`flex flex-col items-center py-1 px-1 rounded-md border transition-colors ${
                filters.due === 'today'
                  ? 'bg-sky-500/20 border-sky-500/45 text-sky-300'
                  : summary.today > 0
                  ? 'bg-sky-500/10 border-sky-500/25 text-sky-300 hover:bg-sky-500/15'
                  : 'bg-workspace-surface/40 border-workspace-border/70 text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <span className="text-xs font-semibold font-mono leading-none">
                {summary.today}
              </span>
              <span className="text-[9px] uppercase tracking-wide mt-0.5 opacity-80">
                Today
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setFilters((prev) => ({ ...prev, status: 'done', due: 'all' }))
              }
              title="Show completed tasks"
              className={`flex flex-col items-center py-1 px-1 rounded-md border transition-colors ${
                filters.status === 'done'
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-workspace-surface/40 border-workspace-border/70 text-zinc-400 hover:text-zinc-200 hover:bg-workspace-surface'
              }`}
            >
              <span className="text-xs font-semibold font-mono leading-none">
                {summary.done}
              </span>
              <span className="text-[9px] uppercase tracking-wide mt-0.5 opacity-80">
                Done
              </span>
            </button>
          </div>

          {/* Search, Status, Group, Sort & Filter Controls */}
          <div className="p-2.5 border-b border-workspace-border space-y-2 shrink-0">
            {/* Search Input */}
            <div className="relative">
              <input
                type="text"
                value={filters.query}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, query: e.target.value }))
                }
                placeholder="Search tasks, notes, #tags, @people..."
                className="w-full bg-workspace-surface border border-workspace-border rounded-lg pl-7 pr-6 py-1.5 text-xs text-workspace-text placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
              />
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2 top-2" />
              {filters.query && (
                <button
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, query: '' }))}
                  className="absolute right-1.5 top-1.5 p-0.5 text-zinc-500 hover:text-zinc-300"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Row 1: Status Tabs + Current Note + Filters Toggle */}
            <div className="flex items-center justify-between gap-1.5">
              <div className="inline-flex rounded-md bg-workspace-surface border border-workspace-border p-0.5 text-[10px]">
                {(['open', 'done', 'all'] as TaskStatusFilter[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFilters((prev) => ({ ...prev, status: st }))}
                    className={`px-1.5 py-0.5 rounded capitalize font-medium transition-colors ${
                      filters.status === st
                        ? 'bg-zinc-700 text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!activeNotePath}
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      currentNoteOnly: !prev.currentNoteOnly,
                    }))
                  }
                  title={
                    activeNotePath
                      ? `Only show tasks from ${activeNotePath}`
                      : 'Open a saved Markdown note to filter by current note'
                  }
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                    filters.currentNoteOnly
                      ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                      : 'bg-workspace-surface text-zinc-400 border-workspace-border hover:text-zinc-200'
                  }`}
                >
                  <FileText className="w-2.5 h-2.5" />
                  <span>Note</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowFilterDrawer((v) => !v)}
                  title="Toggle advanced filters (Due, Priority, Person, Tag, Folder)"
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium border transition-colors ${
                    showFilterDrawer || activeAdvancedFilterCount > 0
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-workspace-surface text-zinc-400 border-workspace-border hover:text-zinc-200'
                  }`}
                >
                  <SlidersHorizontal className="w-2.5 h-2.5" />
                  <span>Filter</span>
                  {activeAdvancedFilterCount > 0 && (
                    <span className="font-mono text-[9px] px-1 rounded-full bg-amber-500/30 text-amber-200">
                      {activeAdvancedFilterCount}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Row 2: Group By + Sort By + Asc/Desc */}
            <div className="flex items-center gap-1.5 text-[10px]">
              <div className="flex items-center gap-1 flex-1 min-w-0">
                <span className="text-zinc-500 shrink-0">Group:</span>
                <select
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as TaskGroupBy)}
                  aria-label="Group tasks by"
                  className="flex-1 min-w-0 bg-workspace-surface border border-workspace-border rounded-md px-1.5 py-0.5 text-[10px] text-zinc-300 focus:outline-none focus:border-amber-500"
                >
                  <option value="note">Note</option>
                  <option value="due">Due Date</option>
                  <option value="priority">Priority</option>
                  <option value="person">Person</option>
                  <option value="folder">Folder</option>
                  <option value="none">Flat List</option>
                </select>
              </div>

              <div className="flex items-center gap-1 flex-1 min-w-0">
                <span className="text-zinc-500 shrink-0">Sort:</span>
                <select
                  value={sortBy}
                  onChange={(e) => handleSortByChange(e.target.value as TaskSortBy)}
                  aria-label="Sort tasks by"
                  className="flex-1 min-w-0 bg-workspace-surface border border-workspace-border rounded-md px-1.5 py-0.5 text-[10px] text-zinc-300 focus:outline-none focus:border-amber-500"
                >
                  <option value="modified">Modified</option>
                  <option value="due">Due Date</option>
                  <option value="priority">Priority</option>
                  <option value="note">Note A–Z</option>
                  <option value="text">Text A–Z</option>
                </select>
                <button
                  type="button"
                  onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                  title={sortDir === 'asc' ? 'Ascending (click to reverse)' : 'Descending (click to reverse)'}
                  className="p-0.5 rounded bg-workspace-surface border border-workspace-border text-zinc-400 hover:text-zinc-200 shrink-0"
                >
                  {sortDir === 'asc' ? (
                    <ArrowUpNarrowWide className="w-3 h-3" />
                  ) : (
                    <ArrowDownWideNarrow className="w-3 h-3" />
                  )}
                </button>
              </div>
            </div>

            {/* Collapsible Filter Drawer */}
            {showFilterDrawer && (
              <div className="pt-1.5 border-t border-workspace-border/70 grid grid-cols-2 gap-1.5 text-[10px]">
                <select
                  value={filters.due}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      due: e.target.value as TaskDueFilter,
                    }))
                  }
                  aria-label="Filter by due date"
                  className="bg-workspace-surface border border-workspace-border rounded-md px-1.5 py-1 text-[10px] text-zinc-300 focus:outline-none focus:border-amber-500"
                >
                  <option value="all">Due: Any</option>
                  <option value="overdue">Due: Overdue</option>
                  <option value="today">Due: Today</option>
                  <option value="week">Due: Next 7 Days</option>
                  <option value="has_date">Due: Has Date</option>
                  <option value="no_date">Due: No Date</option>
                </select>

                <select
                  value={filters.priority}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      priority: e.target.value as TaskPriorityFilter,
                    }))
                  }
                  aria-label="Filter by priority"
                  className="bg-workspace-surface border border-workspace-border rounded-md px-1.5 py-1 text-[10px] text-zinc-300 focus:outline-none focus:border-amber-500"
                >
                  <option value="all">Priority: Any</option>
                  <option value="highest">Highest (P0)</option>
                  <option value="high">High (P1)</option>
                  <option value="medium">Medium (P2)</option>
                  <option value="low">Low (P3)</option>
                  <option value="none">No Priority</option>
                </select>

                <select
                  value={filters.personPath}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, personPath: e.target.value }))
                  }
                  aria-label="Filter by person"
                  className="bg-workspace-surface border border-workspace-border rounded-md px-1.5 py-1 text-[10px] text-zinc-300 focus:outline-none focus:border-amber-500"
                >
                  <option value="">Person: Any</option>
                  <option value="__unassigned__">Unassigned</option>
                  {availablePeople.map((p) => (
                    <option key={p.path} value={p.path}>
                      @{p.name}
                    </option>
                  ))}
                </select>

                <select
                  value={filters.tag}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, tag: e.target.value }))
                  }
                  aria-label="Filter by tag"
                  className="bg-workspace-surface border border-workspace-border rounded-md px-1.5 py-1 text-[10px] text-zinc-300 focus:outline-none focus:border-amber-500"
                >
                  <option value="">Tag: Any</option>
                  {availableTags.map((t) => (
                    <option key={t} value={t}>
                      #{t}
                    </option>
                  ))}
                </select>

                <select
                  value={filters.folder}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, folder: e.target.value }))
                  }
                  aria-label="Filter by folder"
                  className="col-span-2 bg-workspace-surface border border-workspace-border rounded-md px-1.5 py-1 text-[10px] text-zinc-300 focus:outline-none focus:border-amber-500"
                >
                  <option value="">Folder: All Folders</option>
                  <option value="__root__">Workspace Root</option>
                  {availableFolders.map((f) => (
                    <option key={f} value={f}>
                      {f}/
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Active Filter Pills */}
            {hasAnyActiveFilter && (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                {filters.currentNoteOnly && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[10px]">
                    <FileText className="w-2.5 h-2.5" />
                    <span>Current Note</span>
                    <button
                      type="button"
                      onClick={() =>
                        setFilters((prev) => ({ ...prev, currentNoteOnly: false }))
                      }
                      className="hover:text-white"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                )}
                {filters.due !== 'all' && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px]">
                    <Calendar className="w-2.5 h-2.5" />
                    <span>{dueFilterLabel(filters.due)}</span>
                    <button
                      type="button"
                      onClick={() => setFilters((prev) => ({ ...prev, due: 'all' }))}
                      className="hover:text-white"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                )}
                {filters.priority !== 'all' && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-300 border border-orange-500/30 text-[10px]">
                    <Flag className="w-2.5 h-2.5" />
                    <span>{priorityFilterLabel(filters.priority)}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setFilters((prev) => ({ ...prev, priority: 'all' }))
                      }
                      className="hover:text-white"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                )}
                {filters.personPath && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 text-[10px]">
                    <User className="w-2.5 h-2.5" />
                    <span className="truncate max-w-[100px]">{selectedPersonName}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setFilters((prev) => ({ ...prev, personPath: '' }))
                      }
                      className="hover:text-white"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                )}
                {filters.tag && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px]">
                    <Hash className="w-2.5 h-2.5" />
                    <span>{filters.tag}</span>
                    <button
                      type="button"
                      onClick={() => setFilters((prev) => ({ ...prev, tag: '' }))}
                      className="hover:text-white"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                )}
                {filters.folder && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700 text-[10px]">
                    <Folder className="w-2.5 h-2.5" />
                    <span className="truncate max-w-[110px]">
                      {filters.folder === '__root__' ? 'Root' : `${filters.folder}/`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setFilters((prev) => ({ ...prev, folder: '' }))}
                      className="hover:text-white"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="text-[10px] text-zinc-400 hover:text-zinc-200 underline underline-offset-2 ml-auto"
                >
                  Clear
                </button>
              </div>
            )}

            {/* Excluded Folders Quick Notice (if configured) */}
            {excludedFolders.length > 0 && (
              <button
                type="button"
                onClick={onOpenTasksSettings}
                title={`Excluded folders: ${excludedFolders.join(', ')}`}
                className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-workspace-surface/40 hover:bg-workspace-surface border border-workspace-border/60 text-[10px] text-zinc-400 hover:text-zinc-200 transition-colors"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <FolderX className="w-3 h-3 text-amber-400 shrink-0" />
                  <span className="truncate">
                    Excluding {excludedFolders.length}{' '}
                    {excludedFolders.length === 1 ? 'folder' : 'folders'}
                  </span>
                </span>
                <span className="text-amber-400 shrink-0">Edit</span>
              </button>
            )}
          </div>

          {/* Task List / Groups */}
          <div className="flex-1 overflow-y-auto p-2 space-y-2">
            {allTasks.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center p-5 gap-2.5 mt-4">
                <CheckSquare className="w-8 h-8 text-zinc-600 stroke-[1.4]" />
                <div className="space-y-1">
                  <div className="text-xs font-medium text-zinc-300">No Tasks Found</div>
                  <p className="text-[11px] text-zinc-500 leading-relaxed">
                    Add Markdown checkboxes like <code className="text-amber-300">- [ ] Review spec</code>{' '}
                    in any note to see them here. Supports <code className="text-zinc-300">📅 YYYY-MM-DD</code>,{' '}
                    <code className="text-zinc-300">p1–p3</code>, <code className="text-zinc-300">#tags</code>, and{' '}
                    <code className="text-indigo-300">@people</code>.
                  </p>
                </div>
              </div>
            ) : filteredTasks.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center p-5 gap-2 mt-2">
                <div className="text-xs text-zinc-400">
                  {filters.status === 'open' && summary.open === 0 && !hasAnyActiveFilter
                    ? 'All workspace tasks are completed!'
                    : 'No tasks match your current filters.'}
                </div>
                {hasAnyActiveFilter && (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="px-2.5 py-1 rounded-md bg-workspace-surface hover:bg-zinc-700 text-amber-300 text-[11px] border border-workspace-border transition-colors"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            ) : (
              groups.map((group) => {
                const isCollapsed = Boolean(collapsedGroups[group.key]);
                const showGroupHeader = groupBy !== 'none';

                return (
                  <div
                    key={group.key}
                    className={
                      showGroupHeader
                        ? 'rounded-lg border border-workspace-border bg-workspace-surface/30 overflow-hidden'
                        : 'space-y-1.5'
                    }
                  >
                    {showGroupHeader && (
                      <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 bg-workspace-surface/70 border-b border-workspace-border/70">
                        <button
                          type="button"
                          onClick={() => toggleGroupCollapse(group.key)}
                          className="flex items-center gap-1.5 min-w-0 flex-1 text-left hover:text-white transition-colors"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                          )}
                          {groupBy === 'note' && (
                            <FileText className="w-3 h-3 text-sky-400 shrink-0" />
                          )}
                          {groupBy === 'folder' && (
                            <Folder className="w-3 h-3 text-amber-400 shrink-0" />
                          )}
                          {groupBy === 'due' &&
                            (group.key === 'overdue' ? (
                              <AlertCircle className="w-3 h-3 text-rose-400 shrink-0" />
                            ) : (
                              <Clock className="w-3 h-3 text-sky-400 shrink-0" />
                            ))}
                          {groupBy === 'priority' && (
                            <Flag className="w-3 h-3 text-orange-400 shrink-0" />
                          )}
                          {groupBy === 'person' && (
                            <User className="w-3 h-3 text-indigo-400 shrink-0" />
                          )}
                          <span
                            className={`text-[11px] font-medium truncate ${
                              group.accent === 'danger'
                                ? 'text-rose-300'
                                : group.accent === 'amber'
                                ? 'text-amber-300'
                                : 'text-zinc-200'
                            }`}
                          >
                            {group.label}
                          </span>
                          {group.sublabel && (
                            <span className="text-[10px] text-zinc-500 truncate">
                              · {group.sublabel}
                            </span>
                          )}
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          {group.notePath && (
                            <button
                              type="button"
                              onClick={() => onOpenFile(group.notePath!)}
                              title={`Open ${group.notePath}`}
                              className="p-0.5 rounded text-zinc-500 hover:text-sky-300 transition-colors"
                            >
                              <FileText className="w-3 h-3" />
                            </button>
                          )}
                          {group.personPath && (
                            <button
                              type="button"
                              onClick={() => onOpenPersonInSidebar(group.personPath!)}
                              title={`Inspect ${group.label} in People sidebar`}
                              className="p-0.5 rounded text-zinc-500 hover:text-indigo-300 transition-colors"
                            >
                              <User className="w-3 h-3" />
                            </button>
                          )}
                          <span className="text-[10px] font-mono text-zinc-500 px-1">
                            {group.items.length}
                          </span>
                        </div>
                      </div>
                    )}

                    {!isCollapsed && (
                      <div
                        className={
                          showGroupHeader
                            ? 'divide-y divide-workspace-border/50'
                            : 'space-y-1.5'
                        }
                      >
                        {group.items.map((task) => {
                          const busy = togglingKey === task.id;
                          const dueBucket = classifyDueBucket(task.dueDate, todayStr);
                          const isOverdue = !task.done && dueBucket === 'overdue';
                          const isDueToday = !task.done && dueBucket === 'today';
                          const indentPx = showNestedIndent
                            ? Math.min(task.indentLevel, 3) * 14
                            : 0;
                          const showParentBreadcrumb =
                            !showNestedIndent && Boolean(task.parentText);

                          return (
                            <div
                              key={`${group.key}:${task.id}`}
                              style={indentPx > 0 ? { paddingLeft: `${indentPx + 8}px` } : undefined}
                              className={
                                showGroupHeader
                                  ? 'group px-2 py-1.5 hover:bg-workspace-surface/60 transition-colors relative'
                                  : 'group p-2 rounded-lg bg-workspace-surface/50 border border-workspace-border hover:border-zinc-700 transition-colors'
                              }
                            >
                              {indentPx > 0 && (
                                <span
                                  style={{ left: `${indentPx}px` }}
                                  className="absolute top-1.5 bottom-1.5 w-px bg-zinc-700/70"
                                />
                              )}

                              {showParentBreadcrumb && (
                                <div className="flex items-center gap-1 text-[10px] text-zinc-500 mb-0.5 truncate pl-5">
                                  <CornerDownRight className="w-2.5 h-2.5 shrink-0 text-zinc-600" />
                                  <span className="truncate">{task.parentText}</span>
                                </div>
                              )}

                              <div className="flex items-start gap-2">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleToggleTaskClick(task)}
                                  title={task.done ? 'Mark as open' : 'Mark as done'}
                                  className="mt-0.5 text-zinc-400 hover:text-amber-300 shrink-0 disabled:opacity-50"
                                >
                                  {task.done ? (
                                    <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
                                  ) : (
                                    <Square
                                      className={`w-3.5 h-3.5 ${
                                        isOverdue ? 'text-rose-400' : 'text-amber-400'
                                      }`}
                                    />
                                  )}
                                </button>

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-start gap-1">
                                    <div
                                      onClick={() => onOpenFile(task.notePath, task.lineNumber)}
                                      className={`flex-1 min-w-0 text-xs leading-snug break-words cursor-pointer ${
                                        task.done
                                          ? 'line-through text-zinc-500'
                                          : 'text-zinc-200 hover:text-white'
                                      }`}
                                    >
                                      {task.text}
                                    </div>
                                    {onUpdateTaskDueDate && !task.dueDate && (
                                      <button
                                        type="button"
                                        disabled={updatingDueKey === task.id}
                                        onClick={(e) => handleOpenDuePicker(task, e)}
                                        title="Add due date"
                                        className={`p-0.5 rounded text-zinc-500 hover:text-amber-300 hover:bg-zinc-800/80 transition-all shrink-0 disabled:opacity-40 ${
                                          duePickerTarget?.task.id === task.id
                                            ? 'opacity-100 text-amber-300 bg-zinc-800/80'
                                            : 'opacity-50 group-hover:opacity-100'
                                        }`}
                                      >
                                        <CalendarPlus className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>

                                  {/* Metadata Badges Row */}
                                  {(task.priority ||
                                    task.dueDate ||
                                    task.people.length > 0 ||
                                    task.tags.length > 0) && (
                                    <div className="mt-1 flex flex-wrap items-center gap-1">
                                      {task.priority && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const p: TaskPriorityFilter = task.priority || 'none';
                                            setFilters((prev) => ({
                                              ...prev,
                                              priority: prev.priority === p ? 'all' : p,
                                            }));
                                          }}
                                          title={`Filter by ${PRIORITY_META[task.priority].label} priority`}
                                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded border text-[9px] font-medium ${PRIORITY_META[task.priority].badgeClass}`}
                                        >
                                          <Flag className="w-2.5 h-2.5" />
                                          <span>{PRIORITY_META[task.priority].label}</span>
                                        </button>
                                      )}

                                      {task.dueDate && (
                                        <button
                                          type="button"
                                          disabled={!onUpdateTaskDueDate || updatingDueKey === task.id}
                                          onClick={(e) => handleOpenDuePicker(task, e)}
                                          title={
                                            onUpdateTaskDueDate
                                              ? `Due ${task.dueDate} — click to edit or clear`
                                              : `Due ${task.dueDate}`
                                          }
                                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded border text-[9px] font-medium transition-colors disabled:cursor-default ${
                                            isOverdue
                                              ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border-rose-500/40'
                                              : isDueToday
                                              ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40'
                                              : task.done
                                              ? 'bg-zinc-800/70 hover:bg-zinc-700/80 text-zinc-500 border-zinc-700/60'
                                              : 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border-sky-500/30'
                                          }`}
                                        >
                                          <Calendar className="w-2.5 h-2.5" />
                                          <span>{formatDueDateLabel(task.dueDate, todayStr)}</span>
                                        </button>
                                      )}

                                      {task.people.map((person) => (
                                        <button
                                          key={person.path}
                                          type="button"
                                          onClick={(e) => {
                                            if (e.ctrlKey || e.metaKey) {
                                              onOpenPersonInSidebar(person.path);
                                            } else {
                                              setFilters((prev) => ({
                                                ...prev,
                                                personPath:
                                                  prev.personPath === person.path
                                                    ? ''
                                                    : person.path,
                                              }));
                                            }
                                          }}
                                          title={`Filter by @${person.name} (Ctrl+Click to open in People)`}
                                          className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 text-[9px] transition-colors"
                                        >
                                          <span
                                            style={{
                                              backgroundColor: getDeterministicColor(person.name),
                                            }}
                                            className="w-1.5 h-1.5 rounded-full shrink-0"
                                          />
                                          <span>@{person.name}</span>
                                        </button>
                                      ))}

                                      {task.tags.map((tag) => (
                                        <button
                                          key={tag}
                                          type="button"
                                          onClick={() =>
                                            setFilters((prev) => ({
                                              ...prev,
                                              tag: prev.tag === tag ? '' : tag,
                                            }))
                                          }
                                          title={`Filter by #${tag}`}
                                          className={`inline-flex items-center px-1.5 py-0.2 rounded border text-[9px] transition-colors ${
                                            filters.tag === tag
                                              ? 'bg-emerald-500/25 text-emerald-200 border-emerald-500/50'
                                              : 'bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 border-zinc-700/70'
                                          }`}
                                        >
                                          #{tag}
                                        </button>
                                      ))}
                                    </div>
                                  )}

                                  {/* Source Location Context */}
                                  <div
                                    onClick={() => onOpenFile(task.notePath, task.lineNumber)}
                                    className="mt-1 flex items-center gap-1.5 text-[10px] text-zinc-500 hover:text-zinc-300 cursor-pointer truncate"
                                  >
                                    {groupBy !== 'note' && (
                                      <>
                                        <FileText className="w-2.5 h-2.5 shrink-0 text-sky-400/80" />
                                        <span className="truncate">{task.noteTitle}</span>
                                      </>
                                    )}
                                    {task.section && (
                                      <span className="truncate text-zinc-500">
                                        {groupBy !== 'note' ? '· ' : '§ '}
                                        {task.section}
                                      </span>
                                    )}
                                    <span className="font-mono text-zinc-600 shrink-0">
                                      L{task.lineNumber}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      <DueDatePickerPopover
        anchorEl={duePickerTarget?.anchorEl ?? null}
        currentDueDate={duePickerTarget?.task.dueDate ?? ''}
        todayStr={todayStr}
        weekStartsOn={weekStartsOn}
        onSelectDate={(nextDate) => void handleSelectDueDate(nextDate)}
        onClose={() => setDuePickerTarget(null)}
      />
    </div>
  );
};
