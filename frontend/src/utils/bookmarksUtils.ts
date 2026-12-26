import { FileNode } from '../types/workspace';
import { BookmarkGroup, BookmarkItem, BookmarksData } from '../types/bookmarks';
import { RecentFileEntry } from './recentFiles';
import { isPathInTree, isUntitledPath } from './fileTreeUtils';

export const BOOKMARK_GROUP_COLORS = [
  '#3b82f6', // blue
  '#10b981', // emerald
  '#f59e0b', // amber
  '#f43f5e', // rose
  '#a855f7', // purple
  '#0ea5e9', // sky
  '#f97316', // orange
  '#71717a', // zinc
] as const;

export function createEmptyBookmarksData(): BookmarksData {
  return {
    version: 1,
    pinned: [],
    groups: [],
  };
}

function generateGroupId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `grp-${Date.now().toString(36)}-${rand}`;
}

function isAbsoluteExternalPath(p: string): boolean {
  return p.startsWith('/') || /^[a-zA-Z]:[/\\]/.test(p);
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
}

function remapPathPrefix(p: string, oldPath: string, newPath: string): string {
  if (p === oldPath) return newPath;
  const prefix = `${oldPath}/`;
  if (p.startsWith(prefix)) {
    return newPath + p.slice(oldPath.length);
  }
  return p;
}

function reorderArray<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function isWorkspaceBookmarkablePath(
  root: FileNode | null,
  path?: string | null,
  tabId?: string | null
): boolean {
  if (!path || isUntitledPath(tabId ?? path)) return false;
  return isPathInTree(root, path);
}

export function isPathPinned(data: BookmarksData, path?: string | null): boolean {
  if (!path) return false;
  const norm = normalizePath(path);
  return data.pinned.some((entry) => entry.path === norm);
}

export function getGroupsForPath(data: BookmarksData, path?: string | null): BookmarkGroup[] {
  if (!path) return [];
  const norm = normalizePath(path);
  return data.groups.filter((g) => g.items.some((item) => item.path === norm));
}

export function isPathBookmarked(data: BookmarksData, path?: string | null): boolean {
  return getGroupsForPath(data, path).length > 0;
}

export function togglePinnedNote(
  data: BookmarksData,
  path: string,
  label?: string,
  nowISO = new Date().toISOString()
): BookmarksData {
  const norm = normalizePath(path);
  if (!norm) return data;
  const exists = data.pinned.some((entry) => entry.path === norm);
  if (exists) {
    return {
      ...data,
      pinned: data.pinned.filter((entry) => entry.path !== norm),
    };
  }
  const cleanLabel = label?.trim();
  return {
    ...data,
    pinned: [
      {
        path: norm,
        ...(cleanLabel ? { label: cleanLabel } : {}),
        pinnedAt: nowISO,
      },
      ...data.pinned,
    ],
  };
}

export function updatePinnedNoteLabel(
  data: BookmarksData,
  path: string,
  label: string
): BookmarksData {
  const norm = normalizePath(path);
  const cleanLabel = label.trim();
  return {
    ...data,
    pinned: data.pinned.map((entry) => {
      if (entry.path !== norm) return entry;
      if (cleanLabel) {
        return { ...entry, label: cleanLabel };
      }
      const { label: _omit, ...rest } = entry;
      return rest;
    }),
  };
}

export function reorderPinnedNotes(
  data: BookmarksData,
  fromIndex: number,
  toIndex: number
): BookmarksData {
  const next = reorderArray(data.pinned, fromIndex, toIndex);
  return next === data.pinned ? data : { ...data, pinned: next };
}

export function createBookmarkGroup(
  data: BookmarksData,
  name: string,
  color: string = BOOKMARK_GROUP_COLORS[0]
): { data: BookmarksData; group: BookmarkGroup } {
  const cleanName = name.trim();
  const group: BookmarkGroup = {
    id: generateGroupId(),
    name: cleanName || 'New Group',
    color: color.trim() || BOOKMARK_GROUP_COLORS[0],
    items: [],
  };
  return {
    data: {
      ...data,
      groups: [...data.groups, group],
    },
    group,
  };
}

export function updateBookmarkGroup(
  data: BookmarksData,
  groupId: string,
  patch: { name?: string; color?: string }
): BookmarksData {
  return {
    ...data,
    groups: data.groups.map((g) => {
      if (g.id !== groupId) return g;
      const nextName = patch.name !== undefined ? patch.name.trim() || g.name : g.name;
      const nextColor = patch.color !== undefined ? patch.color.trim() : g.color;
      return {
        ...g,
        name: nextName,
        color: nextColor,
      };
    }),
  };
}

export function deleteBookmarkGroup(data: BookmarksData, groupId: string): BookmarksData {
  const next = data.groups.filter((g) => g.id !== groupId);
  return next.length === data.groups.length ? data : { ...data, groups: next };
}

export function reorderBookmarkGroups(
  data: BookmarksData,
  fromIndex: number,
  toIndex: number
): BookmarksData {
  const next = reorderArray(data.groups, fromIndex, toIndex);
  return next === data.groups ? data : { ...data, groups: next };
}

export function addItemToBookmarkGroup(
  data: BookmarksData,
  groupId: string,
  item: BookmarkItem
): BookmarksData {
  const norm = normalizePath(item.path);
  if (!norm) return data;
  const cleanLabel = item.label?.trim();
  return {
    ...data,
    groups: data.groups.map((g) => {
      if (g.id !== groupId) return g;
      if (g.items.some((existing) => existing.path === norm)) {
        return g;
      }
      return {
        ...g,
        items: [
          ...g.items,
          {
            path: norm,
            isDir: Boolean(item.isDir),
            ...(cleanLabel ? { label: cleanLabel } : {}),
          },
        ],
      };
    }),
  };
}

export function removeItemFromBookmarkGroup(
  data: BookmarksData,
  groupId: string,
  path: string
): BookmarksData {
  const norm = normalizePath(path);
  return {
    ...data,
    groups: data.groups.map((g) => {
      if (g.id !== groupId) return g;
      const nextItems = g.items.filter((item) => item.path !== norm);
      return nextItems.length === g.items.length ? g : { ...g, items: nextItems };
    }),
  };
}

export function setItemGroupMemberships(
  data: BookmarksData,
  item: { path: string; isDir: boolean; label?: string },
  targetGroupIds: string[]
): BookmarksData {
  const norm = normalizePath(item.path);
  if (!norm) return data;
  const targetSet = new Set(targetGroupIds);
  const hasExplicitLabel = item.label !== undefined;
  const cleanLabel = item.label?.trim() || '';

  return {
    ...data,
    groups: data.groups.map((g) => {
      const existingIdx = g.items.findIndex((entry) => entry.path === norm);
      const shouldInclude = targetSet.has(g.id);

      if (shouldInclude && existingIdx === -1) {
        return {
          ...g,
          items: [
            ...g.items,
            {
              path: norm,
              isDir: Boolean(item.isDir),
              ...(cleanLabel ? { label: cleanLabel } : {}),
            },
          ],
        };
      }

      if (shouldInclude && existingIdx !== -1 && hasExplicitLabel) {
        const nextItems = [...g.items];
        const curr = nextItems[existingIdx];
        if (cleanLabel) {
          nextItems[existingIdx] = { ...curr, isDir: Boolean(item.isDir), label: cleanLabel };
        } else {
          const { label: _omit, ...rest } = curr;
          nextItems[existingIdx] = { ...rest, isDir: Boolean(item.isDir) };
        }
        return { ...g, items: nextItems };
      }

      if (!shouldInclude && existingIdx !== -1) {
        return {
          ...g,
          items: g.items.filter((entry) => entry.path !== norm),
        };
      }

      return g;
    }),
  };
}

export function updateBookmarkItemLabel(
  data: BookmarksData,
  groupId: string,
  path: string,
  label: string
): BookmarksData {
  const norm = normalizePath(path);
  const cleanLabel = label.trim();
  return {
    ...data,
    groups: data.groups.map((g) => {
      if (g.id !== groupId) return g;
      return {
        ...g,
        items: g.items.map((item) => {
          if (item.path !== norm) return item;
          if (cleanLabel) {
            return { ...item, label: cleanLabel };
          }
          const { label: _omit, ...rest } = item;
          return rest;
        }),
      };
    }),
  };
}

export function reorderBookmarkGroupItems(
  data: BookmarksData,
  groupId: string,
  fromIndex: number,
  toIndex: number
): BookmarksData {
  return {
    ...data,
    groups: data.groups.map((g) => {
      if (g.id !== groupId) return g;
      const nextItems = reorderArray(g.items, fromIndex, toIndex);
      return nextItems === g.items ? g : { ...g, items: nextItems };
    }),
  };
}

export function moveBookmarkItemBetweenGroups(
  data: BookmarksData,
  fromGroupId: string,
  toGroupId: string,
  path: string,
  targetIndex?: number
): BookmarksData {
  if (fromGroupId === toGroupId) return data;
  const norm = normalizePath(path);
  const sourceGroup = data.groups.find((g) => g.id === fromGroupId);
  const destGroup = data.groups.find((g) => g.id === toGroupId);
  if (!sourceGroup || !destGroup) return data;
  const item = sourceGroup.items.find((entry) => entry.path === norm);
  if (!item) return data;

  return {
    ...data,
    groups: data.groups.map((g) => {
      if (g.id === fromGroupId) {
        return { ...g, items: g.items.filter((entry) => entry.path !== norm) };
      }
      if (g.id === toGroupId) {
        if (g.items.some((entry) => entry.path === norm)) {
          return g;
        }
        const nextItems = [...g.items];
        if (
          typeof targetIndex === 'number' &&
          targetIndex >= 0 &&
          targetIndex <= nextItems.length
        ) {
          nextItems.splice(targetIndex, 0, item);
        } else {
          nextItems.push(item);
        }
        return { ...g, items: nextItems };
      }
      return g;
    }),
  };
}

export function remapBookmarksForMove(
  data: BookmarksData,
  oldPath: string,
  newPath: string
): { data: BookmarksData; changed: boolean } {
  const normOld = normalizePath(oldPath);
  const normNew = normalizePath(newPath);
  if (!normOld || !normNew || normOld === normNew) {
    return { data, changed: false };
  }

  let changed = false;

  const nextPinned: BookmarksData['pinned'] = [];
  const seenPinned = new Set<string>();
  for (const entry of data.pinned) {
    const mapped = remapPathPrefix(entry.path, normOld, normNew);
    if (mapped !== entry.path) changed = true;
    if (seenPinned.has(mapped)) {
      changed = true;
      continue;
    }
    seenPinned.add(mapped);
    nextPinned.push(mapped === entry.path ? entry : { ...entry, path: mapped });
  }

  const nextGroups = data.groups.map((group) => {
    let groupChanged = false;
    const nextItems: BookmarkItem[] = [];
    const seenItems = new Set<string>();
    for (const item of group.items) {
      const mapped = remapPathPrefix(item.path, normOld, normNew);
      if (mapped !== item.path) {
        changed = true;
        groupChanged = true;
      }
      if (seenItems.has(mapped)) {
        changed = true;
        groupChanged = true;
        continue;
      }
      seenItems.add(mapped);
      nextItems.push(mapped === item.path ? item : { ...item, path: mapped });
    }
    return groupChanged ? { ...group, items: nextItems } : group;
  });

  if (!changed) return { data, changed: false };
  return {
    data: {
      ...data,
      pinned: nextPinned,
      groups: nextGroups,
    },
    changed: true,
  };
}

export function removeBookmarksByPrefix(
  data: BookmarksData,
  deletedPath: string
): { data: BookmarksData; changed: boolean } {
  const normDeleted = normalizePath(deletedPath);
  if (!normDeleted) return { data, changed: false };
  const prefix = `${normDeleted}/`;
  const matches = (p: string) => p === normDeleted || p.startsWith(prefix);

  const nextPinned = data.pinned.filter((entry) => !matches(entry.path));
  let changed = nextPinned.length !== data.pinned.length;

  const nextGroups = data.groups.map((group) => {
    const nextItems = group.items.filter((item) => !matches(item.path));
    if (nextItems.length !== group.items.length) {
      changed = true;
      return { ...group, items: nextItems };
    }
    return group;
  });

  if (!changed) return { data, changed: false };
  return {
    data: {
      ...data,
      pinned: nextPinned,
      groups: nextGroups,
    },
    changed: true,
  };
}

export function migrateLegacyRecentPins(
  data: BookmarksData,
  recentFiles: RecentFileEntry[],
  tree: FileNode | null
): { data: BookmarksData; migratedCount: number } {
  const existing = new Set(data.pinned.map((entry) => entry.path));
  const additions: BookmarksData['pinned'] = [];

  for (const entry of recentFiles) {
    if (!entry.pinned) continue;
    if (isAbsoluteExternalPath(entry.path)) continue;
    const norm = normalizePath(entry.path);
    if (!norm || existing.has(norm)) continue;
    if (tree && !isPathInTree(tree, norm)) continue;
    existing.add(norm);
    additions.push({
      path: norm,
      pinnedAt: new Date(entry.lastUsedAt || Date.now()).toISOString(),
    });
  }

  if (additions.length === 0) {
    return { data, migratedCount: 0 };
  }

  return {
    data: {
      ...data,
      pinned: [...data.pinned, ...additions],
    },
    migratedCount: additions.length,
  };
}

export function syncRecentPinsWithBookmarks(
  recentFiles: RecentFileEntry[],
  data: BookmarksData
): RecentFileEntry[] {
  const pinnedSet = new Set(data.pinned.map((entry) => entry.path));
  let changed = false;
  const next = recentFiles.map((entry) => {
    if (isAbsoluteExternalPath(entry.path)) {
      return entry;
    }
    const shouldBePinned = pinnedSet.has(normalizePath(entry.path));
    if (Boolean(entry.pinned) === shouldBePinned) {
      return entry;
    }
    changed = true;
    return { ...entry, pinned: shouldBePinned };
  });
  return changed ? next : recentFiles;
}

export function collectOpenableGroupNotePaths(
  group: BookmarkGroup,
  root: FileNode | null
): string[] {
  return group.items
    .filter((item) => !item.isDir && isPathInTree(root, item.path))
    .map((item) => item.path);
}
