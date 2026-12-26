import { describe, expect, it } from 'vitest';
import { FileNode } from '../types/workspace';
import {
  DEFAULT_NEW_NOTE_FILENAME_PATTERN,
  DEFAULT_NEW_NOTE_TEMPLATE,
  NewNoteConfig,
  buildExplorerNewNotePrefill,
  buildNewTabNoteMetadata,
  buildNoteFilenameFromPattern,
  buildPredefinedNoteTarget,
  deduplicateGeneratedFilename,
  extractTitleFromNoteFilename,
  formatDateWithPattern,
  hasExplicitFileExtension,
  isStandardMarkdownFilename,
  remapNewNoteFolderPatternForMove,
  renderNewNoteTemplate,
  resolveExplorerNewFileName,
  resolveNewNoteDateFormat,
  resolveNewNoteFolderPath,
  resolveWorkspaceNewNoteFolderConfig,
  validateNewNoteFolderPattern,
} from './noteTemplates';

const SAMPLE_DATE = new Date(2026, 11, 19, 8, 5, 0); // Saturday, 2026-12-19 08:05

const baseConfig: NewNoteConfig = {
  useDatedFilename: true,
  dateFormatMode: 'calendar',
  customDateFormat: 'YYYY-MM-DD',
  calendarDateFormat: 'YYYY-MM-DD',
  filenamePattern: DEFAULT_NEW_NOTE_FILENAME_PATTERN,
  useTemplate: true,
  template: DEFAULT_NEW_NOTE_TEMPLATE,
};

const sampleTree: FileNode = {
  name: 'root',
  path: '',
  isDir: true,
  children: [
    { name: '2026-12-19.md', path: '2026-12-19.md', isDir: false },
    { name: '2026-12-19 (2).md', path: '2026-12-19 (2).md', isDir: false },
    {
      name: 'Projects',
      path: 'Projects',
      isDir: true,
      children: [
        { name: '2026-12-19.md', path: 'Projects/2026-12-19.md', isDir: false },
        { name: '2026-12-19 - Kickoff.md', path: 'Projects/2026-12-19 - Kickoff.md', isDir: false },
      ],
    },
  ],
};

describe('noteTemplates', () => {
  describe('resolveNewNoteDateFormat & formatDateWithPattern', () => {
    it('syncs with calendar date format by default', () => {
      expect(
        resolveNewNoteDateFormat({
          dateFormatMode: 'calendar',
          customDateFormat: 'YYYYMMDD',
          calendarDateFormat: 'DD.MM.YYYY',
        })
      ).toBe('DD.MM.YYYY');
    });

    it('uses custom date format when mode is custom', () => {
      expect(
        resolveNewNoteDateFormat({
          dateFormatMode: 'custom',
          customDateFormat: 'YYYY_MM_DD',
          calendarDateFormat: 'YYYY-MM-DD',
        })
      ).toBe('YYYY_MM_DD');
    });

    it('falls back to YYYY-MM-DD when pattern is invalid', () => {
      expect(
        resolveNewNoteDateFormat({
          dateFormatMode: 'custom',
          customDateFormat: 'YYYY-MM',
          calendarDateFormat: 'YYYY-MM-DD',
        })
      ).toBe('YYYY-MM-DD');
    });

    it('formats dates across presets', () => {
      expect(formatDateWithPattern(SAMPLE_DATE, 'YYYY-MM-DD')).toBe('2026-12-19');
      expect(formatDateWithPattern(SAMPLE_DATE, 'DD.MM.YYYY')).toBe('19.12.2026');
      expect(formatDateWithPattern(SAMPLE_DATE, 'YYYYMMDD')).toBe('20261219');
    });
  });

  describe('buildNoteFilenameFromPattern', () => {
    it('renders pattern with date and title', () => {
      expect(
        buildNoteFilenameFromPattern('{{date}} - {{title}}.md', 'YYYY-MM-DD', 'Sprint Plan', SAMPLE_DATE)
      ).toBe('2026-12-19 - Sprint Plan.md');
    });

    it('strips trailing separator cleanly when title is empty', () => {
      expect(
        buildNoteFilenameFromPattern('{{date}} - {{title}}.md', 'YYYY-MM-DD', '', SAMPLE_DATE)
      ).toBe('2026-12-19.md');
      expect(
        buildNoteFilenameFromPattern('{{date}}_{{title}}.md', 'YYYYMMDD', '', SAMPLE_DATE)
      ).toBe('20261219.md');
    });

    it('sanitizes unsafe characters and formats filename time without colons', () => {
      expect(
        buildNoteFilenameFromPattern('{{date}}_{{time}} - {{title}}.md', 'YYYY-MM-DD', 'Q4: Plan/Review', SAMPLE_DATE)
      ).toBe('2026-12-19_08-05 - Q4 Plan Review.md');
    });
  });

  describe('buildExplorerNewNotePrefill', () => {
    it('returns empty prefill when dated filenames are disabled', () => {
      expect(
        buildExplorerNewNotePrefill({ ...baseConfig, useDatedFilename: false }, SAMPLE_DATE)
      ).toEqual({ initialValue: '', cursorPosition: 0, isDatedPrefill: false });
    });

    it('prefills date prefix with cursor at end for default pattern', () => {
      expect(buildExplorerNewNotePrefill(baseConfig, SAMPLE_DATE)).toEqual({
        initialValue: '2026-12-19 - ',
        cursorPosition: 13,
        isDatedPrefill: true,
      });
    });

    it('places cursor at start when title precedes date', () => {
      expect(
        buildExplorerNewNotePrefill(
          { ...baseConfig, filenamePattern: '{{title}} - {{date}}.md' },
          SAMPLE_DATE
        )
      ).toEqual({
        initialValue: ' - 2026-12-19',
        cursorPosition: 0,
        isDatedPrefill: true,
      });
    });

    it('prefills date only when pattern omits {{title}}', () => {
      expect(
        buildExplorerNewNotePrefill({ ...baseConfig, filenamePattern: '{{date}}.md' }, SAMPLE_DATE)
      ).toEqual({
        initialValue: '2026-12-19',
        cursorPosition: 10,
        isDatedPrefill: true,
      });
    });
  });

  describe('hasExplicitFileExtension & isStandardMarkdownFilename', () => {
    it('does not confuse dotted dates with file extensions', () => {
      expect(hasExplicitFileExtension('19.12.2026')).toBe(false);
      expect(hasExplicitFileExtension('19.12.2026 - Meeting')).toBe(false);
      expect(hasExplicitFileExtension('19.12.2026 - Meeting.md')).toBe(true);
      expect(hasExplicitFileExtension('notes.txt')).toBe(true);
      expect(hasExplicitFileExtension('diagram.mmd')).toBe(true);
    });

    it('recognizes standard markdown files and excludes excalidraw markdown', () => {
      expect(isStandardMarkdownFilename('note.md')).toBe(true);
      expect(isStandardMarkdownFilename('note.markdown')).toBe(true);
      expect(isStandardMarkdownFilename('sketch.excalidraw.md')).toBe(false);
      expect(isStandardMarkdownFilename('notes.txt')).toBe(false);
    });
  });

  describe('resolveExplorerNewFileName', () => {
    it('creates dated filename when user types a title after prefill', () => {
      const prefill = buildExplorerNewNotePrefill(baseConfig, SAMPLE_DATE);
      expect(
        resolveExplorerNewFileName({
          rawInput: '2026-12-19 - Architecture Notes',
          isDir: false,
          defaultExt: '.md',
          prefill,
          config: baseConfig,
          parentPath: '',
          treeRoot: sampleTree,
          now: SAMPLE_DATE,
        })
      ).toBe('2026-12-19 - Architecture Notes.md');
    });

    it('auto-increments date-only note when user presses Enter without a title and file exists', () => {
      const prefill = buildExplorerNewNotePrefill(baseConfig, SAMPLE_DATE);
      // Root already has 2026-12-19.md and 2026-12-19 (2).md
      expect(
        resolveExplorerNewFileName({
          rawInput: '2026-12-19 - ',
          isDir: false,
          defaultExt: '.md',
          prefill,
          config: baseConfig,
          parentPath: '',
          treeRoot: sampleTree,
          now: SAMPLE_DATE,
        })
      ).toBe('2026-12-19 (3).md');

      // Projects/ has 2026-12-19.md -> should pick (2)
      expect(
        resolveExplorerNewFileName({
          rawInput: '2026-12-19 -',
          isDir: false,
          defaultExt: '.md',
          prefill,
          config: baseConfig,
          parentPath: 'Projects',
          treeRoot: sampleTree,
          now: SAMPLE_DATE,
        })
      ).toBe('2026-12-19 (2).md');
    });

    it('does not auto-increment when user types an explicit colliding custom title', () => {
      const prefill = buildExplorerNewNotePrefill(baseConfig, SAMPLE_DATE);
      expect(
        resolveExplorerNewFileName({
          rawInput: '2026-12-19 - Kickoff',
          isDir: false,
          defaultExt: '.md',
          prefill,
          config: baseConfig,
          parentPath: 'Projects',
          treeRoot: sampleTree,
          now: SAMPLE_DATE,
        })
      ).toBe('2026-12-19 - Kickoff.md');
    });

    it('appends .md cleanly for dotted date formats like DD.MM.YYYY', () => {
      const dotConfig: NewNoteConfig = { ...baseConfig, calendarDateFormat: 'DD.MM.YYYY' };
      const prefill = buildExplorerNewNotePrefill(dotConfig, SAMPLE_DATE);
      expect(
        resolveExplorerNewFileName({
          rawInput: '19.12.2026 - Daily Standup',
          isDir: false,
          defaultExt: '.md',
          prefill,
          config: dotConfig,
          parentPath: '',
          treeRoot: null,
          now: SAMPLE_DATE,
        })
      ).toBe('19.12.2026 - Daily Standup.md');
    });

    it('preserves explicit non-markdown extensions when user replaces prefill', () => {
      const prefill = buildExplorerNewNotePrefill(baseConfig, SAMPLE_DATE);
      expect(
        resolveExplorerNewFileName({
          rawInput: 'notes.txt',
          isDir: false,
          defaultExt: '.md',
          prefill,
          config: baseConfig,
          parentPath: '',
          treeRoot: sampleTree,
          now: SAMPLE_DATE,
        })
      ).toBe('notes.txt');
    });
  });

  describe('buildNewTabNoteMetadata & deduplicateGeneratedFilename', () => {
    it('generates date-only tab name and auto-increments across open tabs', () => {
      expect(buildNewTabNoteMetadata(baseConfig, [], SAMPLE_DATE)).toEqual({
        name: '2026-12-19.md',
        title: '',
      });

      expect(
        buildNewTabNoteMetadata(
          baseConfig,
          ['2026-12-19.md', '2026-12-19 (2).md'],
          SAMPLE_DATE
        )
      ).toEqual({
        name: '2026-12-19 (3).md',
        title: '',
      });
    });

    it('returns Untitled.md with empty title when dated filenames are disabled', () => {
      expect(
        buildNewTabNoteMetadata({ ...baseConfig, useDatedFilename: false }, [], SAMPLE_DATE)
      ).toEqual({
        name: 'Untitled.md',
        title: '',
      });
    });

    it('deduplicates filenames cleanly', () => {
      const existing = new Set(['2026-12-19.md', '2026-12-19 (2).md']);
      expect(deduplicateGeneratedFilename('2026-12-19.md', (c) => existing.has(c))).toBe(
        '2026-12-19 (3).md'
      );
    });
  });

  describe('extractTitleFromNoteFilename', () => {
    it('extracts custom title after date prefix', () => {
      expect(extractTitleFromNoteFilename('2026-12-19 - Sprint Plan.md', 'YYYY-MM-DD')).toBe(
        'Sprint Plan'
      );
      expect(extractTitleFromNoteFilename('19.12.2026_Review.md', 'DD.MM.YYYY')).toBe('Review');
    });

    it('returns empty string for date-only notes and numbered date-only copies', () => {
      expect(extractTitleFromNoteFilename('2026-12-19.md', 'YYYY-MM-DD')).toBe('');
      expect(extractTitleFromNoteFilename('2026-12-19 (2).md', 'YYYY-MM-DD')).toBe('');
    });

    it('uses stem for non-dated notes', () => {
      expect(extractTitleFromNoteFilename('Ideas.md', 'YYYY-MM-DD')).toBe('Ideas');
    });
  });

  describe('renderNewNoteTemplate', () => {
    it('renders default template with date only when title is empty (Ctrl+N or Explorer Enter)', () => {
      const output = renderNewNoteTemplate(DEFAULT_NEW_NOTE_TEMPLATE, {
        title: '',
        dateFormat: 'YYYY-MM-DD',
        now: SAMPLE_DATE,
      });
      expect(output).toBe(
        `---\ntitle: "2026-12-19"\ndate: 2026-12-19\n---\n\n# 2026-12-19\n\n`
      );
    });

    it('renders default template with date and title when a title is provided', () => {
      const output = renderNewNoteTemplate(DEFAULT_NEW_NOTE_TEMPLATE, {
        title: 'Sprint "Alpha" Plan',
        dateFormat: 'YYYY-MM-DD',
        now: SAMPLE_DATE,
      });
      expect(output).toBe(
        `---\ntitle: "2026-12-19 - Sprint \\"Alpha\\" Plan"\ndate: 2026-12-19\n---\n\n# 2026-12-19 - Sprint "Alpha" Plan\n\n`
      );
    });

    it('strips separator cleanly in alternate {{title}} - {{date}} and {{date}}_{{title}} layouts', () => {
      expect(
        renderNewNoteTemplate('# {{title}} - {{date}}\n', {
          title: '',
          dateFormat: 'YYYY-MM-DD',
          now: SAMPLE_DATE,
        })
      ).toBe('# 2026-12-19\n');

      expect(
        renderNewNoteTemplate('# {{date}}_{{title}}\n', {
          title: '',
          dateFormat: 'DD.MM.YYYY',
          now: SAMPLE_DATE,
        })
      ).toBe('# 19.12.2026\n');
    });

    it('falls back to formatted date on custom templates with {{title}} alone', () => {
      expect(
        renderNewNoteTemplate('# {{title}}\n', {
          title: '',
          dateFormat: 'YYYY-MM-DD',
          now: SAMPLE_DATE,
        })
      ).toBe('# 2026-12-19\n');
    });

    it('avoids duplicating the date if title equals today\'s formatted date', () => {
      expect(
        renderNewNoteTemplate(DEFAULT_NEW_NOTE_TEMPLATE, {
          title: '2026-12-19',
          dateFormat: 'YYYY-MM-DD',
          now: SAMPLE_DATE,
        })
      ).toBe(`---\ntitle: "2026-12-19"\ndate: 2026-12-19\n---\n\n# 2026-12-19\n\n`);
    });

    it('renders all supported date and time tokens', () => {
      const output = renderNewNoteTemplate(
        '{{title}} | {{date}} | {{time}} | {{weekday}} | {{year}}-{{month}}-{{day}}',
        {
          title: 'Log',
          dateFormat: 'DD.MM.YYYY',
          now: SAMPLE_DATE,
        }
      );
      expect(output).toBe('Log | 19.12.2026 | 08:05 | Saturday | 2026-12-19');
    });
  });

  describe('predefined new-note folder helpers', () => {
    it('validates workspace-relative folder patterns', () => {
      expect(validateNewNoteFolderPattern('')).toEqual({ valid: true });
      expect(validateNewNoteFolderPattern('diary/{{year}}/{{year}}-{{month}}')).toEqual({
        valid: true,
      });
      expect(validateNewNoteFolderPattern('diary/[YEAR]/[YEAR]-[MONTH]')).toEqual({
        valid: true,
      });
      expect(validateNewNoteFolderPattern('/etc/notes').valid).toBe(false);
      expect(validateNewNoteFolderPattern('C:\\notes\\diary').valid).toBe(false);
      expect(validateNewNoteFolderPattern('\\\\server\\share\\notes').valid).toBe(false);
      expect(validateNewNoteFolderPattern('diary/../secret').valid).toBe(false);
    });

    it('resolves both {{...}} and [YEAR]/[MONTH]/[DAY] aliases safely', () => {
      expect(
        resolveNewNoteFolderPath('diary/{{year}}/{{year}}-{{month}}', 'YYYY-MM-DD', SAMPLE_DATE)
      ).toBe('diary/2026/2026-12');
      expect(
        resolveNewNoteFolderPath('diary/[YEAR]/[YEAR]-[MONTH]/[DAY]', 'YYYY-MM-DD', SAMPLE_DATE)
      ).toBe('diary/2026/2026-12/19');
      expect(
        resolveNewNoteFolderPath('journal\\{{weekday}}\\{{date}}', 'DD.MM.YYYY', SAMPLE_DATE)
      ).toBe('journal/Saturday/19.12.2026');
      expect(resolveNewNoteFolderPath('notes/bad:dir?/sub.', 'YYYY-MM-DD', SAMPLE_DATE)).toBe(
        'notes/baddir/sub'
      );
      expect(resolveNewNoteFolderPath('/abs/path', 'YYYY-MM-DD', SAMPLE_DATE)).toBe('');
    });

    it('resolves per-workspace config with safe defaults', () => {
      const cfg = resolveWorkspaceNewNoteFolderConfig(
        {
          '/home/sasch/vault': {
            enabled: true,
            folderPattern: 'diary/[YEAR]/[YEAR]-[MONTH]',
            collisionBehavior: 'open-existing',
          },
        },
        '/home/sasch/vault/'
      );
      expect(cfg).toEqual({
        enabled: true,
        folderPattern: 'diary/[YEAR]/[YEAR]-[MONTH]',
        collisionBehavior: 'open-existing',
      });
      expect(resolveWorkspaceNewNoteFolderConfig(undefined, '/other')).toEqual({
        enabled: false,
        folderPattern: '',
        collisionBehavior: 'increment',
      });
    });

    it('builds predefined note targets for increment and open-existing modes', () => {
      const diaryTree: FileNode = {
        name: 'vault',
        path: '',
        isDir: true,
        children: [
          {
            name: 'diary',
            path: 'diary',
            isDir: true,
            children: [
              {
                name: '2026',
                path: 'diary/2026',
                isDir: true,
                children: [
                  {
                    name: '2026-12',
                    path: 'diary/2026/2026-12',
                    isDir: true,
                    children: [
                      {
                        name: '2026-12-19.md',
                        path: 'diary/2026/2026-12/2026-12-19.md',
                        isDir: false,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      };

      expect(
        buildPredefinedNoteTarget({
          folderPattern: 'diary/[YEAR]/[YEAR]-[MONTH]',
          collisionBehavior: 'increment',
          config: baseConfig,
          treeRoot: diaryTree,
          now: SAMPLE_DATE,
        })
      ).toEqual({
        folderPath: 'diary/2026/2026-12',
        fileName: '2026-12-19 (2).md',
        relativePath: 'diary/2026/2026-12/2026-12-19 (2).md',
        shouldOpenExisting: false,
      });

      expect(
        buildPredefinedNoteTarget({
          folderPattern: 'diary/{{year}}/{{year}}-{{month}}',
          collisionBehavior: 'open-existing',
          config: baseConfig,
          treeRoot: diaryTree,
          now: SAMPLE_DATE,
        })
      ).toEqual({
        folderPath: 'diary/2026/2026-12',
        fileName: '2026-12-19.md',
        relativePath: 'diary/2026/2026-12/2026-12-19.md',
        shouldOpenExisting: true,
      });

      expect(
        buildPredefinedNoteTarget({
          folderPattern: '',
          collisionBehavior: 'increment',
          config: { ...baseConfig, useDatedFilename: false },
          treeRoot: diaryTree,
          now: SAMPLE_DATE,
        })
      ).toEqual({
        folderPath: '',
        fileName: 'Untitled.md',
        relativePath: 'Untitled.md',
        shouldOpenExisting: false,
      });
    });

    it('remaps static leading segments when a parent folder is renamed or moved', () => {
      expect(
        remapNewNoteFolderPatternForMove(
          'diary/{{year}}/{{year}}-{{month}}',
          'diary',
          'journal/diary',
          true
        )
      ).toBe('journal/diary/{{year}}/{{year}}-{{month}}');
      expect(
        remapNewNoteFolderPatternForMove('Inbox', 'Inbox', '00_Inbox', true)
      ).toBe('00_Inbox');
      expect(
        remapNewNoteFolderPatternForMove('diary/{{year}}', 'diary', 'journal', false)
      ).toBeNull();
      expect(
        remapNewNoteFolderPatternForMove('{{year}}/notes', '2026', 'archive/2026', true)
      ).toBeNull();
      expect(
        remapNewNoteFolderPatternForMove('other/folder', 'diary', 'journal', true)
      ).toBeNull();
    });
  });
});
