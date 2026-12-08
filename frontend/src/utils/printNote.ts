import { Editor, Node, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import OrderedList from '@tiptap/extension-ordered-list';
import { Markdown } from 'tiptap-markdown';
import { Table } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import { FileNode } from '../types/workspace';
import { resolveRelativePath } from './path';
import { readFile } from './api';
import {
  isExcalidrawFile,
  isMermaidFile,
  resolveDiagramEmbedTarget,
} from './diagramFiles';
import { renderMermaidSvg } from './mermaidRenderer';
import { renderExcalidrawContentToSvg } from './excalidrawFormat';
import { preprocessDiagramEmbeds } from '../components/Editor/DiagramEmbedExtension';
import { preprocessBlankLines } from './markdownClean';

export type PrintTheme = 'light' | 'dark';
export type PrintPaperSize = 'A4' | 'Letter';
export type PrintOrientation = 'portrait' | 'landscape';
export type PrintMargins = 'narrow' | 'normal' | 'wide';
export type PrintFontScale = 'compact' | 'normal' | 'large';

export interface PrintSettings {
  theme: PrintTheme;
  paperSize: PrintPaperSize;
  orientation: PrintOrientation;
  margins: PrintMargins;
  fontScale: PrintFontScale;
  includeFrontmatter: boolean;
  includeHeader: boolean;
  printRawSource: boolean;
  respectFoldedSections: boolean;
}

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  theme: 'light',
  paperSize: 'A4',
  orientation: 'portrait',
  margins: 'normal',
  fontScale: 'normal',
  includeFrontmatter: false,
  includeHeader: false,
  printRawSource: false,
  respectFoldedSections: false,
};

const PRINT_SETTINGS_STORAGE_KEY = 'agy_print_settings';

export function loadPrintSettings(): PrintSettings {
  try {
    const raw = localStorage.getItem(PRINT_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PRINT_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      paperSize: parsed.paperSize === 'Letter' ? 'Letter' : 'A4',
      orientation: parsed.orientation === 'landscape' ? 'landscape' : 'portrait',
      margins:
        parsed.margins === 'narrow' || parsed.margins === 'wide' ? parsed.margins : 'normal',
      fontScale:
        parsed.fontScale === 'compact' || parsed.fontScale === 'large'
          ? parsed.fontScale
          : 'normal',
      includeFrontmatter: Boolean(parsed.includeFrontmatter),
      includeHeader: Boolean(parsed.includeHeader),
      printRawSource: Boolean(parsed.printRawSource),
      respectFoldedSections: Boolean(parsed.respectFoldedSections),
    };
  } catch {
    return { ...DEFAULT_PRINT_SETTINGS };
  }
}

export function savePrintSettings(settings: PrintSettings): void {
  try {
    localStorage.setItem(PRINT_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch (err) {
    console.warn('Failed to save print settings to localStorage', err);
  }
}

export const MARGIN_MM: Record<PrintMargins, number> = {
  narrow: 10,
  normal: 18,
  wide: 26,
};

export const FONT_SCALE_PX: Record<PrintFontScale, number> = {
  compact: 12,
  normal: 14,
  large: 16,
};

export function getPaperDimensionsMm(
  paperSize: PrintPaperSize,
  orientation: PrintOrientation
): { widthMm: number; heightMm: number } {
  const base =
    paperSize === 'Letter'
      ? { widthMm: 215.9, heightMm: 279.4 }
      : { widthMm: 210, heightMm: 297 };

  if (orientation === 'landscape') {
    return { widthMm: base.heightMm, heightMm: base.widthMm };
  }
  return base;
}

/**
 * Generates the dynamic @page rule injected while the Print Preview modal is active.
 */
export function buildDynamicPageCss(settings: PrintSettings): string {
  const sizeKeyword = settings.paperSize === 'Letter' ? 'letter' : 'A4';
  const marginMm = MARGIN_MM[settings.margins];
  const bg = settings.theme === 'dark' ? '#18181b' : '#ffffff';
  return `@page { size: ${sizeKeyword} ${settings.orientation}; margin: ${marginMm}mm; background-color: ${bg}; }`;
}

export interface FrontmatterEntry {
  key: string;
  value: string;
}

export interface ParsedFrontmatter {
  raw: string | null;
  entries: FrontmatterEntry[];
  body: string;
}

/**
 * Separates YAML frontmatter (--- ... ---) from the Markdown body and parses
 * top-level YAML fields into clean key-value entries for print rendering.
 */
export function parseNoteFrontmatter(raw: string): ParsedFrontmatter {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n(?:\r?\n)?)?/);
  if (!match) {
    return { raw: null, entries: [], body: raw };
  }

  const fmText = match[1];
  const body = raw.slice(match[0].length);
  const entries: FrontmatterEntry[] = [];
  const lines = fmText.split(/\r?\n/);

  let currentKey: string | null = null;
  let currentValues: string[] = [];

  const flush = () => {
    if (currentKey !== null) {
      entries.push({
        key: currentKey,
        value: currentValues.join(', ').trim(),
      });
    }
    currentKey = null;
    currentValues = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    // Indented YAML list item (`  - value`) or continuation line
    if (/^\s+/.test(line) && currentKey !== null) {
      const listMatch = trimmed.match(/^-\s+(.*)$/);
      if (listMatch) {
        currentValues.push(stripYamlQuotes(listMatch[1].trim()));
      } else {
        currentValues.push(stripYamlQuotes(trimmed));
      }
      continue;
    }

    const kvMatch = line.match(/^([^:]+):(.*)$/);
    if (kvMatch) {
      flush();
      currentKey = kvMatch[1].trim();
      const rawVal = kvMatch[2].trim();
      if (rawVal) {
        // Inline YAML array like `[tag1, tag2]`
        if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
          const inner = rawVal
            .slice(1, -1)
            .split(',')
            .map((item) => stripYamlQuotes(item.trim()))
            .filter(Boolean);
          currentValues.push(...inner);
        } else {
          currentValues.push(stripYamlQuotes(rawVal));
        }
      }
    }
  }
  flush();

  return { raw: fmText.trim() || null, entries, body };
}

function stripYamlQuotes(val: string): string {
  if (
    (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
    (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
  ) {
    return val.slice(1, -1);
  }
  return val;
}

/**
 * Returns the clean display title for a note or diagram (filename without extension).
 */
export function getNoteDisplayTitle(filePath: string): string {
  const base = filePath.split(/[/\\]/).pop() || filePath || 'Untitled';
  return (
    base
      .replace(/\.excalidraw\.md$/i, '')
      .replace(/\.(md|markdown|mmd|mermaid|excalidraw)$/i, '') || base
  );
}

/**
 * Loads the persisted folded heading keys written by HeadingFoldExtension.
 */
export function loadFoldedHeadingKeys(filePath: string): Set<string> {
  if (!filePath) return new Set();
  try {
    const raw = localStorage.getItem(`agy_folded_headings_${filePath}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((k): k is string => typeof k === 'string'));
    }
  } catch {
    // ignore storage read errors
  }
  return new Set();
}

const LINE_PREFIX = String.raw`^(\s*(?:(?:[-*+]\s+(?:\[[ xX]\]\s+)?|>\s+)*))`;
const MONTH_NAMES = String.raw`(?:Jan(?:uar|uary)?|Feb(?:ruar|ruary)?|Mär(?:z)?|Maerz|Mar(?:ch)?|Apr(?:il)?|Mai|May|Jun(?:i|e)?|Jul(?:i|y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Okt(?:ober)?|Oct(?:ober)?|Nov(?:ember)?|Dez(?:ember)?|Dec(?:ember)?)`;
const LEADING_ZERO_DATE_LINE = new RegExp(`${LINE_PREFIX}(0[1-9])\\.(\\s+)`, 'gm');
const MONTH_NAME_DATE_LINE = new RegExp(
  `${LINE_PREFIX}((?:0?[1-9]|[12]\\d|3[01]))\\.(\\s+${MONTH_NAMES}\\b)`,
  'gim'
);

const COMMENT_REGEX = /(?:\\?<!--|\\?&lt;!--)([\s\S]*?)(?:--\\?>|--\\?&gt;)/g;
const PAGEBREAK_INNER_REGEX = /^\s*page[\s-]?break\s*$/i;

/**
 * Prepares Markdown body for clean print rendering:
 * - Heals escaped task checkboxes and prevents date lines from becoming ordered lists.
 * - Converts `<!-- pagebreak -->` (outside code fences/inline code) into a page-break block.
 * - Strips all other HTML comments (including `<!-- gtid:... -->` metadata) completely.
 */
function preprocessMarkdownForPrint(markdown: string): string {
  let out = markdown.replace(/\r\n/g, '\n');
  out = out.replace(/^(\s*[-*+]\s+)\\\[([ xX])\\\](.*)$/gm, '$1[$2]$3');
  out = out.replace(LEADING_ZERO_DATE_LINE, '$1$2\\.$3');
  out = out.replace(MONTH_NAME_DATE_LINE, '$1$2\\.$3');
  out = preprocessBlankLines(out);

  const lines = out.split('\n');
  let inFence = false;
  let fenceChar = '';

  const processedLines: string[] = [];
  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      if (!inFence) {
        inFence = true;
        fenceChar = fenceMatch[1][0];
      } else if (fenceMatch[1][0] === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      processedLines.push(line);
      continue;
    }

    if (inFence) {
      processedLines.push(line);
      continue;
    }

    // Standalone pagebreak line -> emit block-level marker surrounded by blank lines
    const standaloneComment = line.trim().match(/^(?:\\?<!--|\\?&lt;!--)([\s\S]*?)(?:--\\?>|--\\?&gt;)$/);
    if (standaloneComment) {
      if (PAGEBREAK_INNER_REGEX.test(standaloneComment[1])) {
        processedLines.push('', '<div data-print-page-break="true"></div>', '');
      }
      // Drop any other standalone HTML comment line cleanly without leaving stray blank lines
      continue;
    }

    // Split by inline code spans so comments inside backticks stay untouched
    const parts = line.split(/(`[^`]*`)/g);
    let hasPageBreak = false;
    const cleanedLine = parts
      .map((part, idx) => {
        if (idx % 2 === 1) return part;
        return part.replace(COMMENT_REGEX, (_match, inner: string) => {
          if (PAGEBREAK_INNER_REGEX.test(inner)) {
            hasPageBreak = true;
            return '\n\n<div data-print-page-break="true"></div>\n\n';
          }
          return '';
        });
      })
      .join('');

    if (hasPageBreak) {
      processedLines.push(cleanedLine);
    } else {
      processedLines.push(cleanedLine.replace(/\s+$/, ''));
    }
  }

  return preprocessDiagramEmbeds(processedLines.join('\n'));
}

/**
 * Custom TipTap block node that preserves `<div data-print-page-break="true"></div>`
 * across tiptap-markdown parsing.
 */
const PrintPageBreakNode = Node.create({
  name: 'printPageBreak',
  group: 'block',
  atom: true,
  selectable: false,

  parseHTML() {
    return [{ tag: 'div[data-print-page-break]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        class: 'agy-print-page-break',
        'data-print-page-break': 'true',
      }),
    ];
  },
});

/**
 * Lightweight block node preserving diagram embed placeholders during print HTML generation.
 */
const PrintDiagramEmbedNode = Node.create({
  name: 'printDiagramEmbed',
  group: 'block',
  atom: true,
  selectable: false,

  addAttributes() {
    return {
      syntax: {
        default: 'markdown',
        parseHTML: (el) => el.getAttribute('data-diagram-embed') || 'markdown',
        renderHTML: (attrs) => ({ 'data-diagram-embed': attrs.syntax }),
      },
      target: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-target') || '',
        renderHTML: (attrs) => ({ 'data-target': attrs.target }),
      },
      width: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-width') || null,
        renderHTML: (attrs) => (attrs.width ? { 'data-width': attrs.width } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-diagram-embed]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes)];
  },
});

export interface RenderedPrintNote {
  html: string;
  frontmatterEntries: FrontmatterEntry[];
  hasFrontmatter: boolean;
  hasFoldedSections: boolean;
}

/**
 * Renders a Markdown note to clean, print-ready HTML using the same TipTap + GFM
 * schema as WysiwygEditor, applying pagebreak nodes, image path resolution,
 * checkbox state normalization, and optional folded-chapter filtering.
 */
export function renderNoteForPrint(
  rawMarkdown: string,
  filePath: string,
  respectFoldedSections: boolean
): RenderedPrintNote {
  const parsed = parseNoteFrontmatter(rawMarkdown);
  const preparedBody = preprocessMarkdownForPrint(parsed.body);

  const editor = new Editor({
    extensions: [
      StarterKit.configure({
        orderedList: false,
        heading: { levels: [1, 2, 3, 4, 5, 6] },
      }),
      OrderedList,
      Markdown.configure({
        html: true,
        linkify: true,
      }),
      PrintPageBreakNode,
      PrintDiagramEmbedNode,
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      Link.configure({ openOnClick: false, autolink: true }),
      Image.configure({ inline: true, allowBase64: true }),
    ],
    content: preparedBody,
  });

  const rawHtml = editor.getHTML();
  editor.destroy();

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="agy-print-root">${rawHtml}</div>`, 'text/html');
  const root = doc.getElementById('agy-print-root');

  if (!root) {
    return {
      html: rawHtml,
      frontmatterEntries: parsed.entries,
      hasFrontmatter: Boolean(parsed.raw),
      hasFoldedSections: false,
    };
  }

  // 1. Detect & optionally apply folded headings matching HeadingFoldExtension keys
  const foldedKeys = loadFoldedHeadingKeys(filePath);
  const seenCounts = new Map<string, number>();
  let hasFoldedSections = false;
  let activeFoldLevel: number | null = null;
  const nodesToRemove: Element[] = [];

  for (const child of Array.from(root.children)) {
    const headingMatch = child.tagName.match(/^H([1-6])$/i);
    if (headingMatch) {
      const level = Number(headingMatch[1]);
      const baseKey = `${level}:${(child.textContent || '').trim()}`;
      const count = seenCounts.get(baseKey) || 0;
      seenCounts.set(baseKey, count + 1);
      const key = `${baseKey}:${count}`;

      if (activeFoldLevel !== null && level > activeFoldLevel) {
        if (respectFoldedSections) {
          nodesToRemove.push(child);
        }
        continue;
      }

      activeFoldLevel = null;
      if (foldedKeys.has(key)) {
        hasFoldedSections = true;
        activeFoldLevel = level;
        if (respectFoldedSections) {
          const badge = doc.createElement('span');
          badge.className = 'agy-print-folded-pill';
          badge.textContent = '…';
          child.appendChild(badge);
        }
      }
      continue;
    }

    if (activeFoldLevel !== null && respectFoldedSections) {
      nodesToRemove.push(child);
    }
  }

  for (const el of nodesToRemove) {
    el.remove();
  }

  // 2. Ensure task list checkboxes carry explicit checked state for print engines
  //    (avoid `disabled` so browsers don't dim checkboxes in exported PDFs)
  root.querySelectorAll('ul[data-type="taskList"] li').forEach((li) => {
    const isChecked = li.getAttribute('data-checked') === 'true';
    const checkbox = li.querySelector<HTMLInputElement>(':scope > label input[type="checkbox"]');
    if (checkbox) {
      if (isChecked) {
        checkbox.setAttribute('checked', 'checked');
      } else {
        checkbox.removeAttribute('checked');
      }
      checkbox.setAttribute('tabindex', '-1');
      checkbox.setAttribute('aria-readonly', 'true');
    }
  });

  // 3. Resolve relative workspace image paths so images load in both root and subfolder notes
  root.querySelectorAll('img').forEach((img) => {
    const src = (img.getAttribute('src') || '').trim();
    if (
      !src ||
      src.startsWith('http://') ||
      src.startsWith('https://') ||
      src.startsWith('data:') ||
      src.startsWith('blob:') ||
      src.startsWith('/')
    ) {
      return;
    }

    if (src.startsWith('assets/')) {
      img.setAttribute('src', `/${src}`);
    } else {
      const resolved = resolveRelativePath(filePath, src);
      img.setAttribute('src', `/${resolved.replace(/^\/+/, '')}`);
    }
  });

  // 4. Keep links clean and safe in preview (external links stay clickable in exported PDF)
  root.querySelectorAll('a').forEach((anchor) => {
    const href = (anchor.getAttribute('href') || '').trim();
    if (href.startsWith('www.')) {
      anchor.setAttribute('href', `https://${href}`);
    }
  });

  return {
    html: root.innerHTML,
    frontmatterEntries: parsed.entries,
    hasFrontmatter: parsed.entries.length > 0,
    hasFoldedSections,
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Renders any supported document (Markdown with inline Mermaid/Excalidraw embeds,
 * standalone Mermaid `.mmd`/`.mermaid`, or standalone Excalidraw `.excalidraw`/`.excalidraw.md`)
 * to print-ready HTML respecting the chosen print theme.
 */
export async function renderDocumentForPrint(
  rawContent: string,
  filePath: string,
  respectFoldedSections: boolean,
  theme: PrintTheme,
  workspaceTree: FileNode | null
): Promise<RenderedPrintNote> {
  // 1. Standalone Mermaid file
  if (isMermaidFile(filePath)) {
    try {
      const { svg } = await renderMermaidSvg(rawContent, theme);
      const html = svg
        ? `<div class="agy-print-diagram agy-print-diagram-standalone">${svg}</div>`
        : `<div class="agy-print-diagram agy-print-diagram-standalone"><span class="agy-print-diagram-error">Empty Mermaid diagram</span></div>`;
      return {
        html,
        frontmatterEntries: [],
        hasFrontmatter: false,
        hasFoldedSections: false,
      };
    } catch (err: any) {
      const msg = escapeHtml(err?.message || 'Failed to render Mermaid diagram');
      return {
        html: `<div class="agy-print-diagram agy-print-diagram-standalone"><span class="agy-print-diagram-error">${msg}</span></div>`,
        frontmatterEntries: [],
        hasFrontmatter: false,
        hasFoldedSections: false,
      };
    }
  }

  // 2. Standalone Excalidraw file (.excalidraw or .excalidraw.md)
  if (isExcalidrawFile(filePath)) {
    try {
      const svg = await renderExcalidrawContentToSvg(rawContent, filePath, theme);
      const html = svg
        ? `<div class="agy-print-diagram agy-print-diagram-standalone">${svg}</div>`
        : `<div class="agy-print-diagram agy-print-diagram-standalone"><span class="agy-print-diagram-error">Empty Excalidraw canvas</span></div>`;
      return {
        html,
        frontmatterEntries: [],
        hasFrontmatter: false,
        hasFoldedSections: false,
      };
    } catch (err: any) {
      const msg = escapeHtml(err?.message || 'Failed to render Excalidraw drawing');
      return {
        html: `<div class="agy-print-diagram agy-print-diagram-standalone"><span class="agy-print-diagram-error">${msg}</span></div>`,
        frontmatterEntries: [],
        hasFrontmatter: false,
        hasFoldedSections: false,
      };
    }
  }

  // 3. Markdown note (hydrating inline ```mermaid blocks and embedded diagram files)
  const base = renderNoteForPrint(rawContent, filePath, respectFoldedSections);
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="agy-print-root">${base.html}</div>`, 'text/html');
  const root = doc.getElementById('agy-print-root');
  if (!root) return base;

  // Hydrate inline ```mermaid fenced blocks
  const mermaidBlocks = Array.from(root.querySelectorAll('pre > code.language-mermaid'));
  for (const codeEl of mermaidBlocks) {
    const preEl = codeEl.parentElement;
    if (!preEl) continue;
    const diagramCode = codeEl.textContent || '';
    const wrapper = doc.createElement('div');
    wrapper.className = 'agy-print-diagram';
    try {
      const { svg } = await renderMermaidSvg(diagramCode, theme);
      wrapper.innerHTML = svg || '<span class="agy-print-diagram-error">Empty Mermaid diagram</span>';
    } catch (err: any) {
      wrapper.innerHTML = `<span class="agy-print-diagram-error">Mermaid error: ${escapeHtml(err?.message || 'Invalid syntax')}</span>`;
    }
    preEl.replaceWith(wrapper);
  }

  // Hydrate embedded diagram files (`![](...)` and `![[...]]`)
  const embedEls = Array.from(root.querySelectorAll('div[data-diagram-embed]'));
  for (const embedEl of embedEls) {
    const target = embedEl.getAttribute('data-target') || '';
    const widthAttr = embedEl.getAttribute('data-width');
    const resolved = resolveDiagramEmbedTarget(workspaceTree, filePath, target);

    const wrapper = doc.createElement('div');
    wrapper.className = 'agy-print-diagram';
    if (widthAttr && Number(widthAttr) > 0) {
      wrapper.setAttribute('style', `max-width: ${Number(widthAttr)}px; margin-left: auto; margin-right: auto;`);
    }

    if (!resolved) {
      wrapper.innerHTML = `<span class="agy-print-diagram-error">Diagram not found: ${escapeHtml(target)}</span>`;
      embedEl.replaceWith(wrapper);
      continue;
    }

    try {
      const fileContent = await readFile(resolved);
      let svg = '';
      if (isMermaidFile(resolved)) {
        const res = await renderMermaidSvg(fileContent, theme);
        svg = res.svg;
      } else if (isExcalidrawFile(resolved)) {
        svg = await renderExcalidrawContentToSvg(fileContent, resolved, theme);
      }
      wrapper.innerHTML = svg || `<span class="agy-print-diagram-error">Empty diagram: ${escapeHtml(target)}</span>`;
    } catch (err: any) {
      wrapper.innerHTML = `<span class="agy-print-diagram-error">Failed to render ${escapeHtml(target)}: ${escapeHtml(err?.message || String(err))}</span>`;
    }
    embedEl.replaceWith(wrapper);
  }

  return {
    ...base,
    html: root.innerHTML,
  };
}
