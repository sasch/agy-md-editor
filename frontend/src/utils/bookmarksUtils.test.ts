import { describe, expect, it } from 'vitest';
import { FileNode } from '../types/workspace';
import { RecentFileEntry } from './recentFiles';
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
} from './bookmarksUtils';

const tree: FileNode = {
  name: 'vault',
  path: '',
  isDir: true,
  children: [
    {
      name: 'projects',
      path: 'projects',
      isDir: true,
      children: [
        { name: 'alpha.md', path: 'projects/alpha.md', isDir: false },
        { name: 'beta.md', path: 'projects/beta.md', isDir: false },
      ],
    },
    { name: 'index.md', path: 'index.md', isDir: false },
  ],
};

describe('bookmarksUtils', () => {
  it('checks workspace bookmarkability and toggles pins', () => {
    expect(isWorkspaceBookmarkablePath(tree, 'index.md', 'index.md')).toBe(true);
    expect(isWorkspaceBookmarkablePath(tree, 'projects', 'projects')).toBe(true);
    expect(isWorkspaceBookmarkablePath(tree, 'untitled-1.md', 'untitled-1.md')).toBe(false);
    expect(isWorkspaceBookmarkablePath(tree, '/outside/file.md', '/outside/file.md')).toBe(false);

    let data = createEmptyBookmarksData();
    data = togglePinnedNote(data, 'index.md', 'Start', '2026-12-26T09:00:00Z');
    expect(isPathPinned(data, 'index.md')).toBe(true);
    expect(data.pinned[0].label).toBe('Start');

    data = updatePinnedNoteLabel(data, 'index.md', 'Home');
    expect(data.pinned[0].label).toBe('Home');

    data = updatePinnedNoteLabel(data, 'index.md', '   ');
    expect(data.pinned[0].label).toBeUndefined();

    data = togglePinnedNote(data, 'projects/alpha.md', undefined, '2026-12-26T09:05:00Z');
    data = reorderPinnedNotes(data, 0, 1);
    expect(data.pinned.map((p) => p.path)).toEqual(['index.md', 'projects/alpha.md']);

    data = togglePinnedNote(data, 'index.md');
    expect(isPathPinned(data, 'index.md')).toBe(false);
  });

  it('manages groups, multi-group membership, labels, and reordering', () => {
    let data = createEmptyBookmarksData();
    const res1 = createBookmarkGroup(data, 'Work', '#3b82f6');
    data = res1.data;
    const g1 = res1.group;
    const res2 = createBookmarkGroup(data, 'Focus', '#10b981');
    data = res2.data;
    const g2 = res2.group;

    data = setItemGroupMemberships(
      data,
      { path: 'projects/alpha.md', isDir: false, label: 'Alpha Spec' },
      [g1.id, g2.id]
    );
    expect(isPathBookmarked(data, 'projects/alpha.md')).toBe(true);
    expect(getGroupsForPath(data, 'projects/alpha.md').map((g) => g.id)).toEqual([g1.id, g2.id]);
    expect(data.groups[0].items[0].label).toBe('Alpha Spec');

    data = addItemToBookmarkGroup(data, g1.id, { path: 'projects', isDir: true });
    data = addItemToBookmarkGroup(data, g1.id, { path: 'projects/beta.md', isDir: false });
    // Adding duplicate path inside same group is ignored
    data = addItemToBookmarkGroup(data, g1.id, { path: 'projects/alpha.md', isDir: false });
    expect(data.groups[0].items).toHaveLength(3);

    data = reorderBookmarkGroupItems(data, g1.id, 2, 0);
    expect(data.groups[0].items.map((i) => i.path)).toEqual([
      'projects/beta.md',
      'projects/alpha.md',
      'projects',
    ]);

    data = updateBookmarkItemLabel(data, g1.id, 'projects/alpha.md', 'Renamed');
    expect(data.groups[0].items[1].label).toBe('Renamed');

    data = updateBookmarkGroup(data, g2.id, { name: 'Deep Focus', color: '#f59e0b' });
    expect(data.groups[1].name).toBe('Deep Focus');
    expect(data.groups[1].color).toBe('#f59e0b');

    data = reorderBookmarkGroups(data, 1, 0);
    expect(data.groups.map((g) => g.id)).toEqual([g2.id, g1.id]);

    data = moveBookmarkItemBetweenGroups(data, g1.id, g2.id, 'projects/beta.md', 0);
    expect(data.groups[0].items.map((i) => i.path)).toEqual([
      'projects/beta.md',
      'projects/alpha.md',
    ]);
    expect(data.groups[1].items.map((i) => i.path)).toEqual(['projects/alpha.md', 'projects']);

    expect(collectOpenableGroupNotePaths(data.groups[1], tree)).toEqual(['projects/alpha.md']);

    data = removeItemFromBookmarkGroup(data, g2.id, 'projects/beta.md');
    expect(data.groups[0].items.map((i) => i.path)).toEqual(['projects/alpha.md']);

    data = deleteBookmarkGroup(data, g2.id);
    expect(data.groups.map((g) => g.id)).toEqual([g1.id]);
  });

  it('remaps moved/renamed folders and removes deleted prefixes', () => {
    let data = createEmptyBookmarksData();
    data = togglePinnedNote(data, 'projects/alpha.md', 'Alpha');
    data = togglePinnedNote(data, 'archive/alpha.md', 'Dup');
    const created = createBookmarkGroup(data, 'Docs');
    data = created.data;
    data = addItemToBookmarkGroup(data, created.group.id, { path: 'projects', isDir: true });
    data = addItemToBookmarkGroup(data, created.group.id, { path: 'projects/alpha.md', isDir: false });
    data = addItemToBookmarkGroup(data, created.group.id, { path: 'index.md', isDir: false });

    const moved = remapBookmarksForMove(data, 'projects', 'archive');
    expect(moved.changed).toBe(true);
    expect(moved.data.pinned.map((p) => p.path)).toEqual(['archive/alpha.md']);
    expect(moved.data.groups[0].items.map((i) => i.path)).toEqual([
      'archive',
      'archive/alpha.md',
      'index.md',
    ]);

    const removed = removeBookmarksByPrefix(moved.data, 'archive');
    expect(removed.changed).toBe(true);
    expect(removed.data.pinned).toEqual([]);
    expect(removed.data.groups[0].items.map((i) => i.path)).toEqual(['index.md']);
  });

  it('migrates legacy recent pins and keeps workspace recent pins synced', () => {
    const recents: RecentFileEntry[] = [
      { path: 'index.md', lastUsedAt: 1000, pinned: true },
      { path: 'projects/alpha.md', lastUsedAt: 2000, pinned: false },
      { path: '/external/note.md', lastUsedAt: 3000, pinned: true },
      { path: 'missing.md', lastUsedAt: 4000, pinned: true },
    ];

    const migrated = migrateLegacyRecentPins(createEmptyBookmarksData(), recents, tree);
    expect(migrated.migratedCount).toBe(1);
    expect(migrated.data.pinned.map((p) => p.path)).toEqual(['index.md']);

    const toggled = togglePinnedNote(migrated.data, 'projects/alpha.md');
    const unpinnedIndex = togglePinnedNote(toggled, 'index.md');
    const synced = syncRecentPinsWithBookmarks(recents, unpinnedIndex);
    expect(synced.find((r) => r.path === 'index.md')?.pinned).toBe(false);
    expect(synced.find((r) => r.path === 'projects/alpha.md')?.pinned).toBe(true);
    // External absolute path pin stays untouched
    expect(synced.find((r) => r.path === '/external/note.md')?.pinned).toBe(true);
  });
});
