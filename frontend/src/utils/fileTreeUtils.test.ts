import { describe, expect, it } from 'vitest';
import { FileNode } from '../types/workspace';
import {
  getAncestorFolderPaths,
  getRevealCapabilities,
  isPathInTree,
  isUntitledPath,
} from './fileTreeUtils';

const sampleTree: FileNode = {
  name: 'vault',
  path: '',
  isDir: true,
  children: [
    {
      name: 'notes',
      path: 'notes',
      isDir: true,
      children: [
        {
          name: '2026',
          path: 'notes/2026',
          isDir: true,
          children: [
            {
              name: 'summary.md',
              path: 'notes/2026/summary.md',
              isDir: false,
            },
          ],
        },
      ],
    },
    {
      name: 'README.md',
      path: 'README.md',
      isDir: false,
    },
  ],
};

describe('fileTreeUtils', () => {
  it('detects untitled tab paths', () => {
    expect(isUntitledPath(undefined)).toBe(true);
    expect(isUntitledPath(null)).toBe(true);
    expect(isUntitledPath('')).toBe(true);
    expect(isUntitledPath('untitled-12345.md')).toBe(true);
    expect(isUntitledPath('notes/untitled-draft.md')).toBe(false);
    expect(isUntitledPath('README.md')).toBe(false);
  });

  it('computes ancestor folder paths', () => {
    expect(getAncestorFolderPaths('')).toEqual([]);
    expect(getAncestorFolderPaths('README.md')).toEqual([]);
    expect(getAncestorFolderPaths('notes/2026/summary.md')).toEqual(['notes', 'notes/2026']);
    expect(getAncestorFolderPaths('a\\b\\c\\note.md')).toEqual(['a', 'a/b', 'a/b/c']);
  });

  it('checks tree membership', () => {
    expect(isPathInTree(null, 'README.md')).toBe(false);
    expect(isPathInTree(sampleTree, '')).toBe(false);
    expect(isPathInTree(sampleTree, 'README.md')).toBe(true);
    expect(isPathInTree(sampleTree, 'notes/2026/summary.md')).toBe(true);
    expect(isPathInTree(sampleTree, 'notes/2026')).toBe(true);
    expect(isPathInTree(sampleTree, '.hidden/secret.md')).toBe(false);
    expect(isPathInTree(sampleTree, '/outside/file.md')).toBe(false);
  });

  it('computes reveal capabilities for all three tab states', () => {
    // Untitled tab
    expect(getRevealCapabilities(sampleTree, 'untitled-1.md', 'untitled-1.md')).toEqual({
      canRevealInExplorer: false,
      canRevealInFileManager: false,
    });
    expect(getRevealCapabilities(sampleTree, 'Draft.md', 'untitled-1.md')).toEqual({
      canRevealInExplorer: false,
      canRevealInFileManager: false,
    });

    // Out-of-workspace or ignored/hidden saved file
    expect(getRevealCapabilities(sampleTree, '/tmp/external.md', '/tmp/external.md')).toEqual({
      canRevealInExplorer: false,
      canRevealInFileManager: true,
    });
    expect(getRevealCapabilities(sampleTree, '.gitignore', '.gitignore')).toEqual({
      canRevealInExplorer: false,
      canRevealInFileManager: true,
    });

    // Saved file present in Explorer tree
    expect(
      getRevealCapabilities(sampleTree, 'notes/2026/summary.md', 'notes/2026/summary.md')
    ).toEqual({
      canRevealInExplorer: true,
      canRevealInFileManager: true,
    });
  });
});
