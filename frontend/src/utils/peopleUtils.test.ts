import { describe, it, expect } from 'vitest';
import {
  buildPersonLinkMarkdown,
  cleanMentionSnippet,
  collectWorkspaceFolders,
  computeForceGraphLayout,
  getPersonInitials,
  inspectPeopleFolderInTree,
  isPersonPath,
  normalizePeopleFolder,
  normalizeWorkspaceKey,
  relativizeFolderToWorkspace,
  remapPeopleFolderForMove,
  resolveWorkspacePeopleFolder,
} from './peopleUtils';
import { FileNode } from '../types/workspace';

describe('peopleUtils', () => {
  it('normalizes People folder paths safely', () => {
    expect(normalizePeopleFolder('')).toBe('People');
    expect(normalizePeopleFolder('  /Team/People/  ')).toBe('Team/People');
    expect(normalizePeopleFolder('../People\\Contacts')).toBe('People/Contacts');
  });

  it('detects person paths inside configured folder', () => {
    expect(isPersonPath('People/Alice Smith.md', 'People')).toBe(true);
    expect(isPersonPath('People/Clients/Bob.md', 'People')).toBe(true);
    expect(isPersonPath('people/alice.markdown', 'People')).toBe(true);
    expect(isPersonPath('Notes/Alice Smith.md', 'People')).toBe(false);
    expect(isPersonPath('People/diagram.excalidraw.md', 'People')).toBe(false);
    expect(isPersonPath('Team/People/Carol.md', 'Team/People')).toBe(true);
  });

  it('computes initials correctly', () => {
    expect(getPersonInitials('Alice Smith')).toBe('AS');
    expect(getPersonInitials('Alice')).toBe('AL');
    expect(getPersonInitials('Dr. Bob van Lee')).toBe('DL');
    expect(getPersonInitials('')).toBe('?');
  });

  it('builds relative person mention links with @ prefix', () => {
    const link = buildPersonLinkMarkdown('Meetings/2026-12-18 Sync.md', {
      name: 'Alice Smith',
      path: 'People/Alice Smith.md',
    });
    expect(link.label).toBe('@Alice Smith');
    expect(link.href).toBe('../People/Alice%20Smith.md');
    expect(link.markdown).toBe('[@Alice Smith](../People/Alice%20Smith.md)');
  });

  it('cleans mention and task snippets for display', () => {
    expect(
      cleanMentionSnippet('- [ ] Ask [@Alice Smith](../People/Alice%20Smith.md) about **API**')
    ).toBe('Ask @Alice Smith about API');
    expect(
      cleanMentionSnippet('- Discussed with [@Bob](People/Bob.md) and [@Carol](<People/Carol V.md>)')
    ).toBe('Discussed with @Bob and @Carol');
  });

  it('computes stable finite force-directed graph coordinates', () => {
    const nodes = [
      { id: 'People/A.md', name: 'A', role: '', org: 'Acme', tags: [], mentionCount: 5, openTaskCount: 1 },
      { id: 'People/B.md', name: 'B', role: '', org: 'Acme', tags: [], mentionCount: 2, openTaskCount: 0 },
      { id: 'People/C.md', name: 'C', role: '', org: 'Beta', tags: [], mentionCount: 1, openTaskCount: 0 },
    ];
    const edges = [
      { source: 'People/A.md', target: 'People/B.md', weight: 3, sharedNotes: ['n1.md', 'n2.md', 'n3.md'] },
    ];
    const layout = computeForceGraphLayout(nodes, edges, 800, 600);
    expect(layout).toHaveLength(3);
    for (const node of layout) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
      expect(node.x).toBeGreaterThanOrEqual(50);
      expect(node.x).toBeLessThanOrEqual(750);
      expect(node.y).toBeGreaterThanOrEqual(50);
      expect(node.y).toBeLessThanOrEqual(550);
    }
  });

  it('resolves per-workspace People folder overrides with global fallback', () => {
    const overrides = {
      [normalizeWorkspaceKey('/home/user/WorkVault/')]: 'Team/Personen',
      [normalizeWorkspaceKey('C:\\Notes\\Personal\\')]: 'Kontakte',
    };

    expect(resolveWorkspacePeopleFolder('People', overrides, '/home/user/WorkVault')).toEqual({
      folder: 'Team/Personen',
      isOverridden: true,
    });
    expect(resolveWorkspacePeopleFolder('People', overrides, 'c:/notes/personal')).toEqual({
      folder: 'Kontakte',
      isOverridden: true,
    });
    expect(resolveWorkspacePeopleFolder('People', overrides, '/home/user/OtherVault')).toEqual({
      folder: 'People',
      isOverridden: false,
    });
  });

  it('collects workspace folders with recursive Markdown counts', () => {
    const tree: FileNode = {
      name: 'Vault',
      path: '',
      isDir: true,
      children: [
        {
          name: 'Personen',
          path: 'Personen',
          isDir: true,
          children: [
            { name: 'Alice.md', path: 'Personen/Alice.md', isDir: false },
            { name: 'sketch.excalidraw.md', path: 'Personen/sketch.excalidraw.md', isDir: false },
            {
              name: 'Clients',
              path: 'Personen/Clients',
              isDir: true,
              children: [{ name: 'Bob.md', path: 'Personen/Clients/Bob.md', isDir: false }],
            },
          ],
        },
        { name: 'Notes', path: 'Notes', isDir: true, children: [] },
      ],
    };

    const folders = collectWorkspaceFolders(tree);
    expect(folders).toEqual([
      { path: 'Notes', mdCount: 0 },
      { path: 'Personen', mdCount: 2 },
      { path: 'Personen/Clients', mdCount: 1 },
    ]);
    expect(inspectPeopleFolderInTree(tree, 'Personen')).toEqual({ exists: true, mdCount: 2 });
    expect(inspectPeopleFolderInTree(tree, 'Missing')).toEqual({ exists: false, mdCount: 0 });
  });

  it('relativizes native Browse folder picks and rejects root or external paths', () => {
    expect(relativizeFolderToWorkspace('/home/sasch/vault', '/home/sasch/vault/03_People')).toEqual({
      ok: true,
      relPath: '03_People',
    });
    expect(relativizeFolderToWorkspace('C:\\Vault', 'c:\\vault\\Team\\Personen')).toEqual({
      ok: true,
      relPath: 'Team/Personen',
    });
    expect(relativizeFolderToWorkspace('/home/sasch/vault', '/home/sasch/vault').ok).toBe(false);
    expect(relativizeFolderToWorkspace('/home/sasch/vault', '/home/sasch/other').ok).toBe(false);
  });

  it('remaps People folder path when renamed or ancestor folder moved', () => {
    expect(remapPeopleFolderForMove('People', 'People', 'Personen', true)).toBe('Personen');
    expect(remapPeopleFolderForMove('Meta/People', 'Meta', '00_Meta', true)).toBe('00_Meta/People');
    expect(remapPeopleFolderForMove('People', 'People', 'Archive/People', true)).toBe('Archive/People');
    expect(remapPeopleFolderForMove('People', 'People/Alice.md', 'People/Alice2.md', false)).toBeNull();
    expect(remapPeopleFolderForMove('People', 'Notes', 'Docs', true)).toBeNull();
  });
});
