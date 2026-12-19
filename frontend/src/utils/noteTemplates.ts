import { FileNode } from '../types/workspace';
import {
  DEFAULT_CALENDAR_NOTE_DATE_FORMAT,
  compileNoteDatePattern,
  doesPathExistInTree,
  formatLocalDateKey,
  formatSampleDatePattern,
  parseDatedNoteFilename,
  sanitizeFilenameSegment,
} from './calendarTemplates';

export type NewNoteDateFormatMode = 'calendar' | 'custom';

export const DEFAULT_NEW_NOTE_FILENAME_PATTERN = '{{date}} - {{title}}.md';

export const PREVIOUS_DEFAULT_NEW_NOTE_TEMPLATE = `---
title: "{{title}}"
date: {{date}}
---

# {{title}}

`;

export const DEFAULT_NEW_NOTE_TEMPLATE = `---
title: "{{date}} - {{title}}"
date: {{date}}
---

# {{date}} - {{title}}

`;

export const NEW_NOTE_TEMPLATE_PLACEHOLDERS: Array<{ token: string; description: string }> = [
  { token: '{{title}}', description: 'Note title' },
  { token: '{{date}}', description: 'Today\'s formatted date' },
  { token: '{{time}}', description: 'Current time (HH:MM)' },
  { token: '{{weekday}}', description: 'Day of the week (e.g. Saturday)' },
  { token: '{{year}}', description: '4-digit year (YYYY)' },
  { token: '{{month}}', description: '2-digit month (MM)' },
  { token: '{{day}}', description: '2-digit day (DD)' },
];

export const NEW_NOTE_FILENAME_PLACEHOLDERS: Array<{ token: string; description: string }> = [
  { token: '{{date}}', description: 'Today\'s formatted date' },
  { token: '{{title}}', description: 'Note title' },
  { token: '{{time}}', description: 'Current time (HH-MM)' },
  { token: '{{weekday}}', description: 'Day of the week' },
  { token: '{{year}}', description: '4-digit year' },
  { token: '{{month}}', description: '2-digit month' },
  { token: '{{day}}', description: '2-digit day' },
];

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export interface NewNoteConfig {
  useDatedFilename: boolean;
  dateFormatMode: NewNoteDateFormatMode;
  customDateFormat: string;
  calendarDateFormat: string;
  filenamePattern: string;
  useTemplate: boolean;
  template: string;
}

export interface ExplorerNotePrefill {
  initialValue: string;
  cursorPosition: number;
  isDatedPrefill: boolean;
}

/**
 * Resolves the effective YYYY/MM/DD date format for new notes, falling back to YYYY-MM-DD
 * if the configured pattern is invalid.
 */
export function resolveNewNoteDateFormat(
  config: Pick<NewNoteConfig, 'dateFormatMode' | 'customDateFormat' | 'calendarDateFormat'>
): string {
  const candidate =
    config.dateFormatMode === 'custom'
      ? config.customDateFormat
      : config.calendarDateFormat;
  if (candidate && compileNoteDatePattern(candidate)) {
    return candidate.trim();
  }
  return DEFAULT_CALENDAR_NOTE_DATE_FORMAT;
}

/**
 * Formats a Date using a YYYY/MM/DD date pattern (e.g. YYYY-MM-DD, DD.MM.YYYY).
 */
export function formatDateWithPattern(date: Date, pattern: string): string {
  const sample = {
    year: String(date.getFullYear()).padStart(4, '0'),
    month: String(date.getMonth() + 1).padStart(2, '0'),
    day: String(date.getDate()).padStart(2, '0'),
  };
  return formatSampleDatePattern(pattern, sample) ?? formatLocalDateKey(date);
}

function buildDateTokenMap(date: Date, dateFormat: string, forFilename: boolean): Record<string, string> {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const formattedDate = formatDateWithPattern(date, dateFormat);
  const weekday = WEEKDAY_NAMES[date.getDay()] ?? '';

  return {
    date: formattedDate,
    time: forFilename ? `${hours}-${minutes}` : `${hours}:${minutes}`,
    weekday,
    year,
    month,
    day,
  };
}

function escapeYamlDoubleQuoted(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

function stripEmptyTitleSeparators(raw: string): string {
  // Collapse dangling separators left behind when {{title}} is empty, e.g. "2026-12-19 - " -> "2026-12-19"
  return raw
    .replace(/\s*[-–—_|:]+\s*$/g, '')
    .replace(/^\s*[-–—_|:]+\s*/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Renders a filename from a pattern (e.g. "{{date}} - {{title}}.md").
 * When title is empty, strips dangling separators cleanly so "{{date}} - {{title}}.md" becomes "2026-12-19.md".
 */
export function buildNoteFilenameFromPattern(
  pattern: string,
  dateFormat: string,
  title: string,
  now: Date = new Date()
): string {
  const effectivePattern = (pattern || DEFAULT_NEW_NOTE_FILENAME_PATTERN).trim();
  const tokens = buildDateTokenMap(now, dateFormat, true);
  const trimmedTitle = title.trim();
  const values: Record<string, string> = {
    ...tokens,
    title: trimmedTitle,
  };

  const withoutExt = effectivePattern.replace(/\.(md|markdown)$/i, '');
  let rendered = withoutExt.replace(/\{\{([a-z_]+)\}\}/g, (match, key: string) => {
    if (!(key in values)) return match;
    return values[key];
  });

  if (!trimmedTitle) {
    rendered = stripEmptyTitleSeparators(rendered);
  }

  const safeBase = sanitizeFilenameSegment(rendered || tokens.date);
  return `${safeBase}.md`;
}

/**
 * Computes the pre-filled text and cursor position for Explorer's inline "New File" input.
 */
export function buildExplorerNewNotePrefill(
  config: Pick<
    NewNoteConfig,
    'useDatedFilename' | 'dateFormatMode' | 'customDateFormat' | 'calendarDateFormat' | 'filenamePattern'
  >,
  now: Date = new Date()
): ExplorerNotePrefill {
  if (!config.useDatedFilename) {
    return { initialValue: '', cursorPosition: 0, isDatedPrefill: false };
  }

  const dateFormat = resolveNewNoteDateFormat(config);
  const tokens = buildDateTokenMap(now, dateFormat, true);
  const effectivePattern = (config.filenamePattern || DEFAULT_NEW_NOTE_FILENAME_PATTERN).trim();
  const withoutExt = effectivePattern.replace(/\.(md|markdown)$/i, '');

  const titleToken = '{{title}}';
  const titleIdx = withoutExt.indexOf(titleToken);

  const replaceNonTitle = (segment: string) =>
    segment.replace(/\{\{([a-z_]+)\}\}/g, (match, key: string) => {
      if (!(key in tokens)) return match;
      return tokens[key];
    });

  if (titleIdx === -1) {
    const rendered = sanitizeFilenameSegment(replaceNonTitle(withoutExt) || tokens.date);
    return {
      initialValue: rendered,
      cursorPosition: rendered.length,
      isDatedPrefill: true,
    };
  }

  const before = replaceNonTitle(withoutExt.slice(0, titleIdx));
  const after = replaceNonTitle(withoutExt.slice(titleIdx + titleToken.length));

  // Keep user-facing separator spacing intact (e.g. "2026-12-19 - ") while stripping unsafe path chars
  const cleanBefore = before.replace(/[<>:"/\\|?*\x00-\x1f]/g, '');
  const cleanAfter = after.replace(/[<>:"/\\|?*\x00-\x1f]/g, '');
  const initialValue = `${cleanBefore}${cleanAfter}`;

  return {
    initialValue,
    cursorPosition: cleanBefore.length,
    isDatedPrefill: initialValue.trim().length > 0,
  };
}

/**
 * Returns true if the filename already ends with a file extension (starting with a letter),
 * avoiding false positives on dotted dates like "19.12.2026" or "19.12.2026 - Notes".
 */
export function hasExplicitFileExtension(name: string): boolean {
  return /\.[a-zA-Z][a-zA-Z0-9_-]{0,14}$/.test(name);
}

/**
 * Returns true for standard Markdown files (excluding Obsidian Excalidraw .excalidraw.md files).
 */
export function isStandardMarkdownFilename(filePathOrName: string): boolean {
  const lower = filePathOrName.toLowerCase();
  if (lower.endsWith('.excalidraw.md')) return false;
  return lower.endsWith('.md') || lower.endsWith('.markdown');
}

/**
 * Appends " (2)", " (3)", ... before the extension if a generated filename already exists.
 */
export function deduplicateGeneratedFilename(
  baseFileName: string,
  exists: (candidate: string) => boolean
): string {
  if (!exists(baseFileName)) return baseFileName;

  const extMatch = baseFileName.match(/(\.[^./\\]+)$/);
  const ext = extMatch ? extMatch[1] : '';
  const stem = ext ? baseFileName.slice(0, -ext.length) : baseFileName;

  let counter = 2;
  while (counter < 1000) {
    const candidate = `${stem} (${counter})${ext}`;
    if (!exists(candidate)) {
      return candidate;
    }
    counter++;
  }
  return `${stem} (${Date.now()})${ext}`;
}

/**
 * Resolves the final Explorer filename from inline input submission.
 * - If the user accepted the generated dated prefill without typing a title, strips trailing
 *   separators (e.g. "2026-12-19 - " -> "2026-12-19.md") and auto-increments on collision.
 * - If the user typed a custom name, preserves it without auto-incrementing so collisions report an error.
 */
export function resolveExplorerNewFileName(options: {
  rawInput: string;
  isDir: boolean;
  defaultExt: '.md' | '.mmd' | '.excalidraw';
  prefill?: ExplorerNotePrefill;
  config?: Pick<
    NewNoteConfig,
    'useDatedFilename' | 'dateFormatMode' | 'customDateFormat' | 'calendarDateFormat' | 'filenamePattern'
  >;
  parentPath: string;
  treeRoot: FileNode | null;
  now?: Date;
}): string | null {
  const { rawInput, isDir, defaultExt, prefill, config, parentPath, treeRoot, now = new Date() } = options;
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed === '.' || trimmed === '..' || trimmed.includes('/') || trimmed.includes('\\')) {
    return null;
  }

  if (isDir) {
    return trimmed;
  }

  // Detect when user pressed Enter directly on the generated dated prefill without adding a title
  if (
    defaultExt === '.md' &&
    prefill?.isDatedPrefill &&
    config?.useDatedFilename &&
    trimmed === prefill.initialValue.trim()
  ) {
    const dateFormat = resolveNewNoteDateFormat(config);
    const dateOnlyName = buildNoteFilenameFromPattern(
      config.filenamePattern,
      dateFormat,
      '',
      now
    );
    return deduplicateGeneratedFilename(dateOnlyName, (candidate) => {
      const relPath = parentPath ? `${parentPath}/${candidate}` : candidate;
      return doesPathExistInTree(treeRoot, relPath);
    });
  }

  if (!hasExplicitFileExtension(trimmed)) {
    return `${trimmed}${defaultExt}`;
  }
  return trimmed;
}

/**
 * Builds the generated filename and default template title for a new Ctrl+N / Tab "+" unsaved tab.
 * Uses a date-only filename (e.g. "2026-12-19.md", auto-incrementing on collision) and empty title
 * so the rendered template starts cleanly with today's date instead of "Untitled".
 */
export function buildNewTabNoteMetadata(
  config: Pick<
    NewNoteConfig,
    'useDatedFilename' | 'dateFormatMode' | 'customDateFormat' | 'calendarDateFormat' | 'filenamePattern'
  >,
  existingTabNames: string[],
  now: Date = new Date()
): { name: string; title: string } {
  if (!config.useDatedFilename) {
    return { name: 'Untitled.md', title: '' };
  }

  const dateFormat = resolveNewNoteDateFormat(config);
  const pattern = (config.filenamePattern || DEFAULT_NEW_NOTE_FILENAME_PATTERN).trim();
  const baseName = buildNoteFilenameFromPattern(pattern, dateFormat, '', now);

  const lowerNames = new Set(existingTabNames.map((n) => n.toLowerCase()));
  const finalName = deduplicateGeneratedFilename(baseName, (candidate) =>
    lowerNames.has(candidate.toLowerCase())
  );

  return {
    name: finalName,
    title: '',
  };
}

/**
 * Extracts the custom title portion from a Markdown filename.
 * - "2026-12-19 - Sprint Plan.md" -> "Sprint Plan"
 * - "2026-12-19.md" -> ""
 * - "2026-12-19 (2).md" -> ""
 * - "Meeting Notes.md" -> "Meeting Notes"
 */
export function extractTitleFromNoteFilename(fileName: string, dateFormat: string): string {
  const baseName = fileName.split(/[/\\]/).pop() || fileName;
  const stem = baseName.replace(/\.(md|markdown)$/i, '').trim();
  if (!stem) return '';

  const parsed = parseDatedNoteFilename(baseName, dateFormat);
  if (parsed) {
    const compiled = compileNoteDatePattern(dateFormat);
    const match = compiled?.regex.exec(stem);
    const matchedPrefix = match?.[1] ?? '';
    const remainder = stem.slice(matchedPrefix.length).replace(/^[\s._\-–—:|]+/, '').trim();
    // Date-only notes (including auto-incremented copies like "2026-12-19 (2)") have no custom title
    if (!remainder || /^\(\d+\)$/.test(remainder)) {
      return '';
    }
    return remainder;
  }

  return stem;
}

/**
 * Renders the user's configured general note Markdown template for a new note.
 * When title is empty:
 * - On lines that also include a date token (e.g. "# {{date}} - {{title}}"), strips the
 *   dangling separator around {{title}} so it renders cleanly as "# 2026-12-19".
 * - On lines with {{title}} alone (e.g. custom "# {{title}}"), falls back to today's formatted date.
 */
export function renderNewNoteTemplate(
  template: string,
  options: {
    title: string;
    dateFormat: string;
    now?: Date;
  }
): string {
  const now = options.now ?? new Date();
  const tokens = buildDateTokenMap(now, options.dateFormat, false);
  const rawTitle = options.title.trim();

  const normalized = (template || DEFAULT_NEW_NOTE_TEMPLATE).replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  let inFrontmatter = false;
  const rendered: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (i === 0 && line.trim() === '---') {
      inFrontmatter = true;
      rendered.push(line);
      continue;
    }
    if (inFrontmatter && line.trim() === '---') {
      inFrontmatter = false;
      rendered.push(line);
      continue;
    }

    const hasDateToken = /\{\{(date|year|month|day|weekday|time)\}\}/.test(line);
    const effectiveTitle = rawTitle === tokens.date && hasDateToken ? '' : rawTitle;

    if (!effectiveTitle && line.includes('{{title}}') && hasDateToken) {
      // Remove dangling separator attached to the empty {{title}} placeholder
      line = line
        .replace(/\s*[-–—_|:]+\s*\{\{title\}\}/g, '')
        .replace(/\{\{title\}\}\s*[-–—_|:]+\s*/g, '')
        .replace(/\s+\{\{title\}\}/g, '')
        .replace(/\{\{title\}\}\s+/g, '')
        .replace(/\{\{title\}\}/g, '');
    }

    const values: Record<string, string> = {
      ...tokens,
      title: effectiveTitle || tokens.date,
    };

    const replaced = line.replace(/\{\{([a-z_]+)\}\}/g, (match, key: string) => {
      if (!(key in values)) return match;
      const val = values[key];
      if (inFrontmatter) {
        return escapeYamlDoubleQuoted(val);
      }
      return val;
    });
    rendered.push(replaced);
  }

  return rendered.join('\n');
}
