import { FileNode } from '../types/workspace';

export interface RecentFileEntry {
  path: string;
  lastUsedAt: number; // epoch ms
  pinned?: boolean;
}

export const MAX_UNPINNED_RECENT_FILES = 20;

const STORAGE_PREFIX = 'agy_recent_files_';

function getStorageKey(workspace: string): string {
  return `${STORAGE_PREFIX}${workspace}`;
}

export function isTrackableRecentPath(filePath: string): boolean {
  if (!filePath || filePath.startsWith('untitled-')) return false;
  return true;
}

/**
 * Sorts entries with pinned items first (most recently used pinned first),
 * followed by unpinned items sorted by `lastUsedAt` descending.
 */
export function sortRecentFiles(entries: RecentFileEntry[]): RecentFileEntry[] {
  return [...entries].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    return b.lastUsedAt - a.lastUsedAt;
  });
}

/**
 * Enforces the unpinned MRU cap while keeping all pinned items intact.
 */
function capRecentFiles(entries: RecentFileEntry[]): RecentFileEntry[] {
  const sorted = sortRecentFiles(entries);
  const pinned: RecentFileEntry[] = [];
  const unpinned: RecentFileEntry[] = [];
  for (const entry of sorted) {
    if (entry.pinned) {
      pinned.push(entry);
    } else if (unpinned.length < MAX_UNPINNED_RECENT_FILES) {
      unpinned.push(entry);
    }
  }
  return [...pinned, ...unpinned];
}

export function loadRecentFiles(workspace: string): RecentFileEntry[] {
  if (!workspace) return [];
  try {
    const raw = localStorage.getItem(getStorageKey(workspace));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const valid: RecentFileEntry[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item.path === 'string' &&
        isTrackableRecentPath(item.path) &&
        !seen.has(item.path)
      ) {
        seen.add(item.path);
        valid.push({
          path: item.path,
          lastUsedAt:
            typeof item.lastUsedAt === 'number' && Number.isFinite(item.lastUsedAt)
              ? item.lastUsedAt
              : Date.now(),
          pinned: Boolean(item.pinned),
        });
      }
    }
    return capRecentFiles(valid);
  } catch (err) {
    console.warn('Failed to load recent files from localStorage', err);
    return [];
  }
}

export function saveRecentFiles(workspace: string, entries: RecentFileEntry[]): void {
  if (!workspace) return;
  try {
    localStorage.setItem(getStorageKey(workspace), JSON.stringify(capRecentFiles(entries)));
  } catch (err) {
    console.warn('Failed to save recent files to localStorage', err);
  }
}

/**
 * Records or bumps a file to the top of its group (preserving pinned status).
 */
export function recordRecentFile(
  entries: RecentFileEntry[],
  filePath: string,
  now = Date.now()
): RecentFileEntry[] {
  if (!isTrackableRecentPath(filePath)) return entries;
  const existing = entries.find((e) => e.path === filePath);
  const nextEntry: RecentFileEntry = {
    path: filePath,
    lastUsedAt: now,
    pinned: existing?.pinned ?? false,
  };
  const rest = entries.filter((e) => e.path !== filePath);
  return capRecentFiles([nextEntry, ...rest]);
}

export function togglePinRecentFile(
  entries: RecentFileEntry[],
  filePath: string
): RecentFileEntry[] {
  const updated = entries.map((e) =>
    e.path === filePath ? { ...e, pinned: !e.pinned } : e
  );
  return capRecentFiles(updated);
}

export function removeRecentFile(
  entries: RecentFileEntry[],
  filePath: string
): RecentFileEntry[] {
  return entries.filter((e) => e.path !== filePath);
}

/**
 * Clears unpinned recent entries while preserving pinned favorites.
 * Pass `includePinned = true` to wipe everything.
 */
export function clearRecentFiles(
  entries: RecentFileEntry[],
  includePinned = false
): RecentFileEntry[] {
  if (includePinned) return [];
  return entries.filter((e) => Boolean(e.pinned));
}

function remapPathPrefix(p: string, oldPath: string, newPath: string): string {
  if (p === oldPath) return newPath;
  const prefix = `${oldPath}/`;
  if (p.startsWith(prefix)) {
    return newPath + p.slice(oldPath.length);
  }
  return p;
}

/**
 * Updates recent entries when a file or parent folder is moved or renamed,
 * deduplicating cleanly if the destination already existed in the list.
 */
export function remapRecentFilesForMove(
  entries: RecentFileEntry[],
  oldPath: string,
  newPath: string
): RecentFileEntry[] {
  let changed = false;
  const byPath = new Map<string, RecentFileEntry>();

  for (const entry of entries) {
    const mapped = remapPathPrefix(entry.path, oldPath, newPath);
    if (mapped !== entry.path) changed = true;
    const prev = byPath.get(mapped);
    if (!prev) {
      byPath.set(mapped, { ...entry, path: mapped });
    } else {
      byPath.set(mapped, {
        path: mapped,
        lastUsedAt: Math.max(prev.lastUsedAt, entry.lastUsedAt),
        pinned: Boolean(prev.pinned || entry.pinned),
      });
    }
  }

  return changed ? capRecentFiles(Array.from(byPath.values())) : entries;
}

/**
 * Removes an entry (or any descendants of a deleted folder) from the recent list.
 */
export function removeRecentFilesByPrefix(
  entries: RecentFileEntry[],
  deletedPath: string
): RecentFileEntry[] {
  const prefix = `${deletedPath}/`;
  const filtered = entries.filter(
    (e) => e.path !== deletedPath && !e.path.startsWith(prefix)
  );
  return filtered.length === entries.length ? entries : filtered;
}

function collectWorkspaceFilePaths(node: FileNode | null, set = new Set<string>()): Set<string> {
  if (!node) return set;
  if (!node.isDir && node.path) {
    set.add(node.path);
  }
  if (node.children) {
    for (const child of node.children) {
      collectWorkspaceFilePaths(child, set);
    }
  }
  return set;
}

/**
 * Prunes workspace-relative entries that no longer exist in the loaded FileNode tree.
 * Absolute paths (opened outside the workspace via File -> Open File...) are kept.
 */
export function pruneMissingRecentFiles(
  entries: RecentFileEntry[],
  tree: FileNode | null
): RecentFileEntry[] {
  if (!tree || entries.length === 0) return entries;
  const existing = collectWorkspaceFilePaths(tree);
  const filtered = entries.filter((entry) => {
    // Keep external absolute paths (e.g. /foo/bar.md or C:\foo\bar.md)
    if (entry.path.startsWith('/') || /^[a-zA-Z]:[/\\]/.test(entry.path)) {
      return true;
    }
    return existing.has(entry.path);
  });
  return filtered.length === entries.length ? entries : filtered;
}

/**
 * Formats a compact relative timestamp (e.g. "now", "5m", "3h", "2d") for sidebar rows.
 */
export function formatCompactRelativeTime(timestampMs: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - timestampMs) / 1000));
  if (diffSec < 60) return 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo`;
  return `${Math.floor(diffMonths / 12)}y`;
}
