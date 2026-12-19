import {
  TaskDueDateFormat,
  TaskDueFilter,
  TaskGroupBy,
  TaskItem,
  TaskPriority,
  TaskPriorityFilter,
  TaskSortBy,
  TaskSortDir,
  TaskStatusFilter,
} from '../types/tasks';
import { normalizeWorkspaceKey } from './peopleUtils';

export const DEFAULT_TASK_DUE_DATE_FORMAT: TaskDueDateFormat = 'emoji';

export const TASK_DUE_DATE_FORMAT_OPTIONS: Array<{
  id: TaskDueDateFormat;
  label: string;
  example: string;
}> = [
  { id: 'emoji', label: 'Emoji (📅 YYYY-MM-DD)', example: '📅 2026-12-20' },
  { id: 'plain', label: 'Plain text (due:YYYY-MM-DD)', example: 'due:2026-12-20' },
  { id: 'at_paren', label: 'At-mention (@due(YYYY-MM-DD))', example: '@due(2026-12-20)' },
  { id: 'dataview', label: 'Dataview ([due:: YYYY-MM-DD])', example: '[due:: 2026-12-20]' },
];

export function normalizeTaskDueDateFormat(raw?: string | null): TaskDueDateFormat {
  switch (raw) {
    case 'plain':
    case 'at_paren':
    case 'dataview':
    case 'emoji':
      return raw;
    default:
      return DEFAULT_TASK_DUE_DATE_FORMAT;
  }
}

export interface PriorityMeta {
  key: TaskPriority;
  label: string;
  shortLabel: string;
  rank: number;
  badgeClass: string;
  dotClass: string;
}

export const PRIORITY_META: Record<TaskPriority, PriorityMeta> = {
  highest: {
    key: 'highest',
    label: 'Highest',
    shortLabel: 'P0',
    rank: 4,
    badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    dotClass: 'bg-rose-400',
  },
  high: {
    key: 'high',
    label: 'High',
    shortLabel: 'P1',
    rank: 3,
    badgeClass: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    dotClass: 'bg-orange-400',
  },
  medium: {
    key: 'medium',
    label: 'Medium',
    shortLabel: 'P2',
    rank: 2,
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    dotClass: 'bg-amber-400',
  },
  low: {
    key: 'low',
    label: 'Low',
    shortLabel: 'P3',
    rank: 1,
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    dotClass: 'bg-sky-400',
  },
  '': {
    key: '',
    label: 'No Priority',
    shortLabel: '',
    rank: 0,
    badgeClass: 'bg-zinc-800 text-zinc-400 border-zinc-700',
    dotClass: 'bg-zinc-500',
  },
};

/**
 * Normalizes a list of workspace-relative excluded folder paths (POSIX slashes, deduplicated).
 */
export function normalizeExcludedFolders(raw?: string[] | null): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const norm = item
      .replace(/\\/g, '/')
      .split('/')
      .map((seg) => seg.trim())
      .filter((seg) => seg && seg !== '.' && seg !== '..')
      .join('/');
    if (!norm) continue;
    const key = norm.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(norm);
  }
  return out;
}

/**
 * Resolves effective excluded folders for a workspace, falling back to global defaults.
 */
export function resolveWorkspaceExcludedFolders(
  defaultFolders: string[] | undefined,
  overrides: Record<string, string[]> | undefined,
  workspacePath?: string | null
): { folders: string[]; isOverridden: boolean } {
  const key = normalizeWorkspaceKey(workspacePath);
  if (key && overrides) {
    const rawOverride = overrides[key] ?? (workspacePath ? overrides[workspacePath] : undefined);
    if (Array.isArray(rawOverride)) {
      return {
        folders: normalizeExcludedFolders(rawOverride),
        isOverridden: true,
      };
    }
  }
  return {
    folders: normalizeExcludedFolders(defaultFolders),
    isOverridden: false,
  };
}

/**
 * Remaps excluded folder paths if a folder (or one of its ancestors) is renamed or moved.
 * Returns null if unchanged.
 */
export function remapExcludedFoldersForMove(
  currentFolders: string[],
  oldRelPath: string,
  newRelPath: string,
  isDir: boolean
): string[] | null {
  if (!isDir || currentFolders.length === 0) return null;
  const oldClean = oldRelPath.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const newClean = newRelPath.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!oldClean || !newClean) return null;
  const oldLower = oldClean.toLowerCase();

  let changed = false;
  const mapped = currentFolders.map((folder) => {
    const curLower = folder.toLowerCase();
    if (curLower === oldLower) {
      changed = true;
      return newClean;
    }
    if (curLower.startsWith(`${oldLower}/`)) {
      changed = true;
      return `${newClean}${folder.slice(oldClean.length)}`;
    }
    return folder;
  });
  return changed ? normalizeExcludedFolders(mapped) : null;
}

/**
 * Returns YYYY-MM-DD in local time.
 */
export function getLocalTodayDateString(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Adds N calendar days to a YYYY-MM-DD date string cleanly without DST drift.
 */
export function addDaysToISODate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Computes signed day difference (dueDate - todayStr) in calendar days.
 */
export function diffISODays(dueDate: string, todayStr: string): number {
  const [y1, m1, d1] = dueDate.split('-').map(Number);
  const [y2, m2, d2] = todayStr.split('-').map(Number);
  const utc1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const utc2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((utc1 - utc2) / 86_400_000);
}

export type DueBucket = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'no_date';

export function classifyDueBucket(dueDate: string, todayStr: string): DueBucket {
  if (!dueDate) return 'no_date';
  const diff = diffISODays(dueDate, todayStr);
  if (diff < 0) return 'overdue';
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff <= 7) return 'week';
  return 'later';
}

export function formatDueDateLabel(dueDate: string, todayStr: string): string {
  if (!dueDate) return '';
  const diff = diffISODays(dueDate, todayStr);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff < -1 && diff >= -14) return `${Math.abs(diff)}d overdue`;
  if (diff > 1 && diff <= 6) {
    const [y, m, d] = dueDate.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    return dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }
  const [y, m, d] = dueDate.split('-').map(Number);
  const todayYear = Number(todayStr.slice(0, 4));
  const dt = new Date(y, (m || 1) - 1, d || 1);
  if (y === todayYear) {
    return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }
  return dueDate;
}

export interface TaskSummaryCounts {
  total: number;
  open: number;
  done: number;
  overdue: number;
  today: number;
}

export function computeTaskSummary(tasks: TaskItem[], todayStr: string): TaskSummaryCounts {
  let open = 0;
  let done = 0;
  let overdue = 0;
  let today = 0;
  for (const t of tasks) {
    if (t.done) {
      done++;
    } else {
      open++;
      if (t.dueDate) {
        if (t.dueDate < todayStr) overdue++;
        else if (t.dueDate === todayStr) today++;
      }
    }
  }
  return { total: tasks.length, open, done, overdue, today };
}

export interface TaskFilterState {
  query: string;
  status: TaskStatusFilter;
  due: TaskDueFilter;
  priority: TaskPriorityFilter;
  personPath: string;
  tag: string;
  folder: string;
  currentNoteOnly: boolean;
}

export const DEFAULT_TASK_FILTERS: TaskFilterState = {
  query: '',
  status: 'open',
  due: 'all',
  priority: 'all',
  personPath: '',
  tag: '',
  folder: '',
  currentNoteOnly: false,
};

function normPath(p?: string | null): string {
  return (p || '').replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
}

export function filterTasks(
  tasks: TaskItem[],
  filters: TaskFilterState,
  todayStr: string,
  activeNotePath?: string | null
): TaskItem[] {
  const q = filters.query.trim().toLowerCase();
  const activeNorm = normPath(activeNotePath);
  const weekEnd = addDaysToISODate(todayStr, 7);

  return tasks.filter((task) => {
    if (filters.status === 'open' && task.done) return false;
    if (filters.status === 'done' && !task.done) return false;

    if (filters.currentNoteOnly) {
      if (!activeNorm || normPath(task.notePath) !== activeNorm) return false;
    }

    if (filters.due !== 'all') {
      if (filters.due === 'no_date' && task.dueDate !== '') return false;
      if (filters.due === 'has_date' && task.dueDate === '') return false;
      if (filters.due === 'overdue' && (!task.dueDate || task.dueDate >= todayStr || task.done)) {
        return false;
      }
      if (filters.due === 'today' && task.dueDate !== todayStr) return false;
      if (filters.due === 'week' && (!task.dueDate || task.dueDate < todayStr || task.dueDate > weekEnd)) {
        return false;
      }
    }

    if (filters.priority !== 'all') {
      if (filters.priority === 'none') {
        if (task.priority !== '') return false;
      } else if (task.priority !== filters.priority) {
        return false;
      }
    }

    if (filters.personPath) {
      if (filters.personPath === '__unassigned__') {
        if (task.people.length > 0) return false;
      } else {
        const target = normPath(filters.personPath);
        if (!task.people.some((p) => normPath(p.path) === target)) return false;
      }
    }

    if (filters.tag) {
      const targetTag = filters.tag.toLowerCase();
      if (!task.tags.some((t) => t.toLowerCase() === targetTag)) return false;
    }

    if (filters.folder) {
      if (filters.folder === '__root__') {
        if (task.folder !== '') return false;
      } else {
        const folderNorm = filters.folder.toLowerCase();
        const taskFolderNorm = task.folder.toLowerCase();
        if (taskFolderNorm !== folderNorm && !taskFolderNorm.startsWith(`${folderNorm}/`)) {
          return false;
        }
      }
    }

    if (q) {
      const matches =
        task.text.toLowerCase().includes(q) ||
        task.noteTitle.toLowerCase().includes(q) ||
        task.notePath.toLowerCase().includes(q) ||
        task.section.toLowerCase().includes(q) ||
        task.parentText.toLowerCase().includes(q) ||
        task.tags.some((t) => t.toLowerCase().includes(q) || `#${t.toLowerCase()}`.includes(q)) ||
        task.people.some((p) => p.name.toLowerCase().includes(q) || `@${p.name.toLowerCase()}`.includes(q));
      if (!matches) return false;
    }

    return true;
  });
}

export function sortTasks(
  tasks: TaskItem[],
  sortBy: TaskSortBy,
  sortDir: TaskSortDir
): TaskItem[] {
  const dir = sortDir === 'asc' ? 1 : -1;
  const copy = [...tasks];

  copy.sort((a, b) => {
    if (sortBy === 'due') {
      const aHas = a.dueDate !== '';
      const bHas = b.dueDate !== '';
      if (aHas !== bHas) return aHas ? -1 : 1; // Always keep undated tasks last
      if (aHas && bHas && a.dueDate !== b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate) * dir;
      }
      const pDiff = PRIORITY_META[b.priority].rank - PRIORITY_META[a.priority].rank;
      if (pDiff !== 0) return pDiff;
      return a.notePath.localeCompare(b.notePath) || a.lineNumber - b.lineNumber;
    }

    if (sortBy === 'priority') {
      const aRank = PRIORITY_META[a.priority].rank;
      const bRank = PRIORITY_META[b.priority].rank;
      if (aRank !== bRank) {
        // Always keep no-priority tasks last
        if (aRank === 0) return 1;
        if (bRank === 0) return -1;
        return (aRank - bRank) * dir;
      }
      if (a.dueDate !== b.dueDate) {
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate.localeCompare(b.dueDate);
      }
      return a.notePath.localeCompare(b.notePath) || a.lineNumber - b.lineNumber;
    }

    if (sortBy === 'note') {
      const cmp = a.noteTitle.localeCompare(b.noteTitle) || a.notePath.localeCompare(b.notePath);
      if (cmp !== 0) return cmp * dir;
      return a.lineNumber - b.lineNumber;
    }

    if (sortBy === 'text') {
      const cmp = a.text.localeCompare(b.text);
      if (cmp !== 0) return cmp * dir;
      return a.notePath.localeCompare(b.notePath) || a.lineNumber - b.lineNumber;
    }

    // Default: 'modified' — recently modified note first (desc) or oldest first (asc),
    // preserving natural line order within the same note.
    if (a.noteModTime !== b.noteModTime) {
      return a.noteModTime.localeCompare(b.noteModTime) * dir;
    }
    if (a.notePath !== b.notePath) {
      return a.notePath.localeCompare(b.notePath);
    }
    return a.lineNumber - b.lineNumber;
  });

  return copy;
}

export interface TaskGroup {
  key: string;
  label: string;
  sublabel?: string;
  accent?: 'danger' | 'amber' | 'sky' | 'indigo' | 'emerald' | 'neutral';
  notePath?: string;
  personPath?: string;
  items: TaskItem[];
}

const DUE_GROUP_ORDER: Array<{ key: DueBucket; label: string; accent: TaskGroup['accent'] }> = [
  { key: 'overdue', label: 'Overdue', accent: 'danger' },
  { key: 'today', label: 'Today', accent: 'amber' },
  { key: 'tomorrow', label: 'Tomorrow', accent: 'sky' },
  { key: 'week', label: 'Next 7 Days', accent: 'indigo' },
  { key: 'later', label: 'Later', accent: 'neutral' },
  { key: 'no_date', label: 'No Due Date', accent: 'neutral' },
];

const PRIORITY_GROUP_ORDER: Array<{ key: TaskPriority; label: string; accent: TaskGroup['accent'] }> = [
  { key: 'highest', label: 'Highest Priority', accent: 'danger' },
  { key: 'high', label: 'High Priority', accent: 'amber' },
  { key: 'medium', label: 'Medium Priority', accent: 'amber' },
  { key: 'low', label: 'Low Priority', accent: 'sky' },
  { key: '', label: 'No Priority', accent: 'neutral' },
];

export function groupTasks(
  tasks: TaskItem[],
  groupBy: TaskGroupBy,
  sortBy: TaskSortBy,
  sortDir: TaskSortDir,
  todayStr: string
): TaskGroup[] {
  const sorted = sortTasks(tasks, sortBy, sortDir);

  if (groupBy === 'none') {
    return sorted.length > 0
      ? [{ key: '__all__', label: 'All Tasks', items: sorted }]
      : [];
  }

  if (groupBy === 'note') {
    const groups = new Map<string, TaskGroup>();
    for (const item of sorted) {
      let g = groups.get(item.notePath);
      if (!g) {
        g = {
          key: item.notePath,
          label: item.noteTitle,
          sublabel: item.folder || undefined,
          notePath: item.notePath,
          items: [],
        };
        groups.set(item.notePath, g);
      }
      g.items.push(item);
    }
    // Preserve natural line order inside each note when sorting by modified or note name
    // so nested sub-tasks stay directly under their parent task.
    if (sortBy === 'modified' || sortBy === 'note') {
      for (const g of groups.values()) {
        g.items.sort((a, b) => a.lineNumber - b.lineNumber);
      }
    }
    return Array.from(groups.values());
  }

  if (groupBy === 'due') {
    const bucketMap = new Map<DueBucket, TaskItem[]>();
    for (const item of sorted) {
      const bucket = classifyDueBucket(item.dueDate, todayStr);
      const list = bucketMap.get(bucket) ?? [];
      list.push(item);
      bucketMap.set(bucket, list);
    }
    const result: TaskGroup[] = [];
    for (const def of DUE_GROUP_ORDER) {
      const items = bucketMap.get(def.key);
      if (items && items.length > 0) {
        result.push({
          key: def.key,
          label: def.label,
          accent: def.accent,
          items,
        });
      }
    }
    return result;
  }

  if (groupBy === 'priority') {
    const prioMap = new Map<TaskPriority, TaskItem[]>();
    for (const item of sorted) {
      const list = prioMap.get(item.priority) ?? [];
      list.push(item);
      prioMap.set(item.priority, list);
    }
    const result: TaskGroup[] = [];
    for (const def of PRIORITY_GROUP_ORDER) {
      const items = prioMap.get(def.key);
      if (items && items.length > 0) {
        result.push({
          key: def.key || '__none__',
          label: def.label,
          accent: def.accent,
          items,
        });
      }
    }
    return result;
  }

  if (groupBy === 'person') {
    const map = new Map<string, TaskGroup>();
    const unassigned: TaskItem[] = [];
    for (const item of sorted) {
      if (item.people.length === 0) {
        unassigned.push(item);
        continue;
      }
      for (const person of item.people) {
        let g = map.get(person.path);
        if (!g) {
          g = {
            key: person.path,
            label: person.name,
            personPath: person.path,
            accent: 'indigo',
            items: [],
          };
          map.set(person.path, g);
        }
        g.items.push(item);
      }
    }
    const groups = Array.from(map.values()).sort((a, b) => {
      if (b.items.length !== a.items.length) return b.items.length - a.items.length;
      return a.label.localeCompare(b.label);
    });
    if (unassigned.length > 0) {
      groups.push({
        key: '__unassigned__',
        label: 'Unassigned',
        accent: 'neutral',
        items: unassigned,
      });
    }
    return groups;
  }

  // groupBy === 'folder'
  const map = new Map<string, TaskGroup>();
  for (const item of sorted) {
    const key = item.folder || '__root__';
    let g = map.get(key);
    if (!g) {
      g = {
        key,
        label: item.folder || 'Workspace Root',
        accent: 'neutral',
        items: [],
      };
      map.set(key, g);
    }
    g.items.push(item);
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.key === '__root__') return -1;
    if (b.key === '__root__') return 1;
    return a.label.localeCompare(b.label);
  });
}

export function getDefaultSortDir(sortBy: TaskSortBy): TaskSortDir {
  switch (sortBy) {
    case 'modified':
    case 'priority':
      return 'desc';
    case 'due':
    case 'note':
    case 'text':
      return 'asc';
  }
}

/**
 * Sorts tasks for display on a single Calendar day: open tasks first (highest priority first),
 * followed by completed tasks muted below them.
 */
export function sortCalendarDayTasks(tasks: TaskItem[]): TaskItem[] {
  return [...tasks].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    const pDiff = PRIORITY_META[b.priority].rank - PRIORITY_META[a.priority].rank;
    if (pDiff !== 0) return pDiff;
    return a.notePath.localeCompare(b.notePath) || a.lineNumber - b.lineNumber;
  });
}

/**
 * Returns open tasks whose due date is strictly before todayStr, ordered oldest-due first,
 * then by priority descending.
 */
export function getOverdueOpenTasks(tasks: TaskItem[], todayStr: string): TaskItem[] {
  return tasks
    .filter((t) => !t.done && Boolean(t.dueDate) && t.dueDate < todayStr)
    .sort((a, b) => {
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      const pDiff = PRIORITY_META[b.priority].rank - PRIORITY_META[a.priority].rank;
      if (pDiff !== 0) return pDiff;
      return a.notePath.localeCompare(b.notePath) || a.lineNumber - b.lineNumber;
    });
}
