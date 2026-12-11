import { preprocessHtmlComments } from '../components/Editor/HtmlCommentExtension';
import { preprocessDiagramEmbeds } from '../components/Editor/DiagramEmbedExtension';

// Optional list/task/blockquote prefix before a date at the start of a line
// e.g. "", "  ", "- ", "  - ", "* ", "- [ ] ", "- [x] ", "> "
const LINE_PREFIX = String.raw`^(\s*(?:(?:[-*+]\s+(?:\[[ xX]\]\s+)?|>\s+)*))`;

const MONTH_NAMES = String.raw`(?:Jan(?:uar|uary)?|Feb(?:ruar|ruary)?|Mär(?:z)?|Maerz|Mar(?:ch)?|Apr(?:il)?|Mai|May|Jun(?:i|e)?|Jul(?:i|y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Okt(?:ober)?|Oct(?:ober)?|Nov(?:ember)?|Dez(?:ember)?|Dec(?:ember)?)`;

// Matches leading-zero dates (e.g. "02. Dez 2026", "- 02. Dez 2026", "- [ ] 05. ...")
const LEADING_ZERO_DATE_LINE = new RegExp(`${LINE_PREFIX}(0[1-9])\\.(\\s+)`, 'gm');
const ESCAPED_LEADING_ZERO_DATE_LINE = new RegExp(`${LINE_PREFIX}(0[1-9])\\\\\\.(\\s+)`, 'gm');

// Matches day + German/English month name (e.g. "1. Dez 2026", "- 15. Januar 2026", "3. May")
const MONTH_NAME_DATE_LINE = new RegExp(
  `${LINE_PREFIX}((?:0?[1-9]|[12]\\d|3[01]))\\.(\\s+${MONTH_NAMES}\\b)`,
  'gim'
);
const ESCAPED_MONTH_NAME_DATE_LINE = new RegExp(
  `${LINE_PREFIX}((?:0?[1-9]|[12]\\d|3[01]))\\\\\\.(\\s+${MONTH_NAMES}\\b)`,
  'gim'
);

// Matches pasted plain text that begins with a date (e.g. "02. Dez 2026" or "15. Januar 2026")
const DATE_TEXT_PREFIX = new RegExp(
  `^\\s*(?:0[1-9]\\.\\s+|(?:0?[1-9]|[12]\\d|3[01])\\.\\s+${MONTH_NAMES}\\b)`,
  'i'
);

/**
 * Returns true if the given single-line text starts with a date like "02. Dez 2026"
 * or "15. Januar 2026" that markdown-it would otherwise parse as an ordered list.
 */
export function isDateText(text: string): boolean {
  if (!text || text.includes('\n')) return false;
  return DATE_TEXT_PREFIX.test(text);
}

const BLANK_LINE_RE = /^[ \t]*$/;
const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const BLOCKQUOTE_BLANK_RE = /^( {0,3}(?:>[ \t]*)+)$/;
const BLOCKQUOTE_LINE_RE = /^( {0,3}(?:>[ \t]*)+)/;

function normalizeBlockquotePrefix(prefix: string): string {
  const depth = (prefix.match(/>/g) || []).length;
  return Array(depth).fill('>').join(' ');
}

function getBlockquoteDepth(line: string): number {
  const m = line.match(BLOCKQUOTE_LINE_RE);
  if (!m) return 0;
  return (m[1].match(/>/g) || []).length;
}

/**
 * Converts extra blank lines outside fenced code blocks into explicit `<p></p>`
 * placeholders so markdown-it/TipTap renders and preserves them as editable empty
 * paragraphs:
 * - Standard single blank line between blocks (`\n\n`) stays untouched (0 empty `<p>`).
 * - Each additional blank line between blocks (`\n\n\n` -> 1, `\n\n\n\n` -> 2, ...) becomes `<p></p>`.
 * - Leading blank lines at the top of the body and trailing blank lines at EOF become `<p></p>`.
 * - Extra blank lines inside blockquotes (`>\n>\n>`) become `> <p></p>`.
 */
export function preprocessBlankLines(markdown: string): string {
  const normalized = markdown.replace(/\r\n/g, '\n');
  if (normalized === '') return '';

  // Strip at most one standard POSIX trailing newline so `Hello\n` has 0 trailing blank lines
  // while `Hello\n\n` has 1 trailing blank line and `Hello\n\n\n` has 2.
  const stripped = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized;
  if (stripped === '') return '';

  const lines = stripped.split('\n');

  // Document consisting exclusively of blank lines (e.g. "\n\n" -> 2 empty paragraphs)
  if (lines.every((l) => BLANK_LINE_RE.test(l))) {
    if (lines.length <= 1) return '';
    const emptyOnly: string[] = [];
    for (let k = 0; k < lines.length; k++) {
      emptyOnly.push('<p></p>');
      if (k < lines.length - 1) emptyOnly.push('');
    }
    return emptyOnly.join('\n');
  }

  const out: string[] = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    if (inFence) {
      out.push(line);
      const closeRe = new RegExp(`^ {0,3}${fenceChar === '`' ? '`' : '~'}{${fenceLen},}[ \\t]*$`);
      if (closeRe.test(line)) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      i++;
      continue;
    }

    const fenceOpen = line.match(FENCE_OPEN_RE);
    if (fenceOpen) {
      const marker = fenceOpen[1];
      const info = fenceOpen[2] || '';
      // CommonMark: backtick fence info strings cannot contain backticks
      if (marker[0] !== '`' || !info.includes('`')) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
        out.push(line);
        i++;
        continue;
      }
    }

    // Run of top-level blank lines
    if (BLANK_LINE_RE.test(line)) {
      let j = i;
      while (j < lines.length && BLANK_LINE_RE.test(lines[j])) {
        j++;
      }
      const count = j - i;

      if (i === 0) {
        // Leading blank lines at top of body / after frontmatter
        for (let k = 0; k < count; k++) {
          out.push('<p></p>', '');
        }
      } else if (j === lines.length) {
        // Trailing blank lines at bottom of file
        out.push('');
        for (let k = 0; k < count; k++) {
          out.push('<p></p>');
          if (k < count - 1) out.push('');
        }
      } else if (count === 1) {
        // Standard single blank line between blocks
        out.push('');
      } else {
        // 2+ blank lines between blocks: preserve (count - 1) extra empty lines
        const extra = count - 1;
        out.push('');
        for (let k = 0; k < extra; k++) {
          out.push('<p></p>', '');
        }
      }

      i = j;
      continue;
    }

    // Run of blank blockquote lines at the same nesting depth (e.g. `>\n>\n>`)
    const bqBlank = line.match(BLOCKQUOTE_BLANK_RE);
    if (bqBlank) {
      const depth = getBlockquoteDepth(line);
      const prefix = normalizeBlockquotePrefix(bqBlank[1]);
      let j = i;
      while (
        j < lines.length &&
        BLOCKQUOTE_BLANK_RE.test(lines[j]) &&
        getBlockquoteDepth(lines[j]) === depth
      ) {
        j++;
      }
      const count = j - i;
      const hasPrevSameDepth = i > 0 && getBlockquoteDepth(lines[i - 1]) >= depth;
      const hasNextSameDepth = j < lines.length && getBlockquoteDepth(lines[j]) >= depth;

      if (!hasPrevSameDepth && hasNextSameDepth) {
        // Leading blank lines inside blockquote
        for (let k = 0; k < count; k++) {
          out.push(`${prefix} <p></p>`, prefix);
        }
      } else if (hasPrevSameDepth && !hasNextSameDepth) {
        // Trailing blank lines inside blockquote
        out.push(prefix);
        for (let k = 0; k < count; k++) {
          out.push(`${prefix} <p></p>`);
          if (k < count - 1) out.push(prefix);
        }
      } else if (hasPrevSameDepth && hasNextSameDepth && count >= 2) {
        // Extra blank lines between blocks inside blockquote
        const extra = count - 1;
        out.push(prefix);
        for (let k = 0; k < extra; k++) {
          out.push(`${prefix} <p></p>`, prefix);
        }
      } else {
        for (let k = i; k < j; k++) {
          out.push(lines[k]);
        }
      }

      i = j;
      continue;
    }

    out.push(line);
    i++;
  }

  return out.join('\n');
}

/**
 * Applies a line-level transform only to lines outside fenced code blocks (` ``` ` / `~~~`).
 */
export function mapOutsideCodeFences(
  markdown: string,
  transformLine: (line: string) => string
): string {
  const lines = markdown.split('\n');
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  return lines
    .map((line) => {
      if (inFence) {
        const closeRe = new RegExp(`^ {0,3}${fenceChar === '`' ? '`' : '~'}{${fenceLen},}[ \\t]*$`);
        if (closeRe.test(line)) {
          inFence = false;
          fenceChar = '';
          fenceLen = 0;
        }
        return line;
      }

      const fenceOpen = line.match(FENCE_OPEN_RE);
      if (fenceOpen) {
        const marker = fenceOpen[1];
        const info = fenceOpen[2] || '';
        if (marker[0] !== '`' || !info.includes('`')) {
          inFence = true;
          fenceChar = marker[0];
          fenceLen = marker.length;
          return line;
        }
      }

      return transformLine(line);
    })
    .join('\n');
}

/**
 * Escapes date lines and heals escaped checkboxes outside fenced code blocks.
 */
export function escapeDateLinesOutsideFences(markdown: string): string {
  return mapOutsideCodeFences(markdown, (line) => {
    let out = line.replace(/^(\s*[-*+]\s+)\\\[([ xX])\\\](.*)$/, '$1[$2]$3');
    out = out.replace(LEADING_ZERO_DATE_LINE, '$1$2\\.$3');
    out = out.replace(MONTH_NAME_DATE_LINE, '$1$2\\.$3');
    return out;
  });
}

/**
 * Prepares raw Markdown before feeding it into TipTap:
 * 1. Heals previously escaped empty checkboxes (`- \[ \]` -> `- [ ] `) outside fenced code blocks.
 * 2. Temporarily escapes date lines (`02. Dez 2026`, `- 02. Dez 2026`, `- [ ] 15. Januar 2026`)
 *    outside fenced code blocks so markdown-it does not parse them as CommonMark ordered lists.
 * 3. Preserves extra blank lines as `<p></p>` nodes so TipTap displays and keeps them.
 * 4. Preserves diagram embeds and HTML comments (`<!-- ... -->`) as lossless nodes.
 */
export function preprocessMarkdown(markdown: string): string {
  let out = markdown.replace(/\r\n/g, '\n');
  out = escapeDateLinesOutsideFences(out);
  out = preprocessBlankLines(out);
  out = preprocessDiagramEmbeds(out);
  return preprocessHtmlComments(out);
}

/**
 * Cleans serialized Markdown output from TipTap so the file on disk stays
 * minimal, idiomatic, and free of editor artifacts while preserving user blank lines:
 * 1. Unescapes empty checkboxes (`- \[ \]` -> `- [ ]`) outside fenced code blocks.
 * 2. Unescapes date lines (`02\. Dez 2026` -> `02. Dez 2026`) outside fenced code blocks.
 * 3. Unescapes any accidentally escaped HTML comments (`\<!--` -> `<!--`) outside fenced code blocks.
 */
export function cleanMarkdownOutput(markdown: string): string {
  return mapOutsideCodeFences(markdown, (line) => {
    let out = line.replace(/^(\s*[-*+]\s+)\\\[([ xX])\\\](.*)$/, '$1[$2]$3');
    out = out.replace(ESCAPED_LEADING_ZERO_DATE_LINE, '$1$2.$3');
    out = out.replace(ESCAPED_MONTH_NAME_DATE_LINE, '$1$2.$3');
    out = out.replace(/\\<!--([\s\S]*?)--\\?>/g, '<!--$1-->');
    return out;
  });
}

export interface FileFormatInfo {
  eol: '\r\n' | '\n';
  trailingNewline: boolean;
}

/**
 * Detects the original file's line-ending style (CRLF vs LF) and whether it ends with a newline.
 */
export function detectFileFormat(raw: string): FileFormatInfo {
  return {
    eol: raw.includes('\r\n') ? '\r\n' : '\n',
    trailingNewline: raw.length === 0 ? false : raw.endsWith('\n'),
  };
}

/**
 * Applies the original file's line-ending style and trailing-newline convention
 * to serialized Markdown while preserving any intentional trailing blank lines.
 */
export function applyFileFormat(markdown: string, format: FileFormatInfo): string {
  // Normalize to LF first
  let out = markdown.replace(/\r\n/g, '\n');

  // Keep intentional trailing blank lines (2+ trailing newlines) intact
  if (!out.endsWith('\n\n')) {
    if (format.trailingNewline) {
      if (out.length > 0 && !out.endsWith('\n')) {
        out += '\n';
      }
    } else {
      out = out.replace(/\n$/, '');
    }
  }

  if (format.eol === '\r\n') {
    out = out.replace(/\n/g, '\r\n');
  }

  return out;
}
