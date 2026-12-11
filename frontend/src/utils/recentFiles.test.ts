import { describe, expect, it } from 'vitest';
import { FileNode } from '../types/workspace';
import {
  clearRecentFiles,
  MAX_UNPINNED_RECENT_FILES,
  pruneMissingRecentFiles,
  recordRecentFile,
  remapRecentFilesForMove,
  removeRecentFilesByPrefix,
  togglePinRecentFile,
} from './recentFiles';

describe('recentFiles utilities', () => {
  it('keeps pinned entries first and caps unpinned entries at MAX_UNPINNED_RECENT_FILES', () => {
    let entries = recordRecentFile([], 'pinned.md', 100);
    entries = togglePinRecentFile(entries, 'pinned.md');

    for (let i = 0; i < MAX_UNPINNED_RECENT_FILES + 5; i++) {
      entries = recordRecentFile(entries, `note-${i}.md`, 200 + i);
    }

    expect(entries[0].path).toBe('pinned.md');
    expect(entries[0].pinned).toBe(true);
    expect(entries.filter((e) => !e.pinned)).toHaveLength(MAX_UNPINNED_RECENT_FILES);

    // clearRecentFiles preserves pinned items by default
    const cleared = clearRecentFiles(entries, false);
    expect(cleared).toHaveLength(1);
    expect(cleared[0].path).toBe('pinned.md');
  });

  it('remaps moved files/folders and prunes deleted workspace files while keeping external paths', () => {
    let entries = recordRecentFile([], 'docs/a.md', 10);
    entries = recordRecentFile(entries, 'docs/sub/b.md', 20);
    entries = recordRecentFile(entries, 'C:\\External\\win.md', 30);
    entries = recordRecentFile(entries, '/tmp/linux.md', 40);

    entries = remapRecentFilesForMove(entries, 'docs', 'archive/docs');
    expect(entries.map((e) => e.path)).toContain('archive/docs/a.md');
    expect(entries.map((e) => e.path)).toContain('archive/docs/sub/b.md');

    entries = removeRecentFilesByPrefix(entries, 'archive/docs/sub');
    expect(entries.map((e) => e.path)).not.toContain('archive/docs/sub/b.md');

    const tree: FileNode = {
      name: 'root',
      path: '',
      isDir: true,
      children: [{ name: 'only.md', path: 'only.md', isDir: false }],
    };
    const pruned = pruneMissingRecentFiles(entries, tree);
    expect(pruned.map((e) => e.path)).toEqual(['/tmp/linux.md', 'C:\\External\\win.md']);
  });
});
