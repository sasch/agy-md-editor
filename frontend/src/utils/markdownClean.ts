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

/**
 * Prepares raw Markdown before feeding it into TipTap:
 * 1. Heals previously escaped empty checkboxes (`- \[ \]` -> `- [ ] `).
 * 2. Temporarily escapes date lines (`02. Dez 2026`, `- 02. Dez 2026`, `- [ ] 15. Januar 2026`)
 *    so markdown-it does not parse them as CommonMark ordered lists.
 * 3. Preserves HTML comments (`<!-- ... -->` and escaped variants) as styled inline nodes.
 */
export function preprocessMarkdown(markdown: string): string {
  let out = markdown.replace(
    /^(\s*[-*+]\s+)\\\[([ xX])\\\](.*)$/gm,
    '$1[$2]$3'
  );
  out = out.replace(LEADING_ZERO_DATE_LINE, '$1$2\\.$3');
  out = out.replace(MONTH_NAME_DATE_LINE, '$1$2\\.$3');
  out = preprocessDiagramEmbeds(out);
  return preprocessHtmlComments(out);
}

/**
 * Cleans serialized Markdown output from TipTap so the file on disk stays
 * minimal, idiomatic, and free of editor artifacts:
 * 1. Removes blank lines inserted between consecutive task list items (`- [ ]` / `- [x]`).
 * 2. Unescapes empty checkboxes (`- \[ \]` -> `- [ ]`).
 * 3. Unescapes date lines (`02\. Dez 2026`, `- 02\. Dez 2026` -> `02. Dez 2026`, `- 02. Dez 2026`).
 * 4. Unescapes any accidentally escaped HTML comments (`\<!--` -> `<!--`).
 */
export function cleanMarkdownOutput(markdown: string): string {
  let out = markdown;

  // 1. Unescape empty checkboxes that markdown-it/prosemirror escaped as \[ \]
  out = out.replace(/^(\s*[-*+]\s+)\\\[([ xX])\\\](.*)$/gm, '$1[$2]$3');

  // 2. Remove blank lines between consecutive task list items (keep todo lists tight)
  out = out.replace(
    /^(\s*[-*+]\s+\[[ xX]\][^\n]*)\n\n(?=\s*[-*+]\s+\[[ xX]\])/gm,
    '$1\n'
  );

  // 3. Unescape date lines so files on disk stay clean without backslashes
  out = out.replace(ESCAPED_LEADING_ZERO_DATE_LINE, '$1$2.$3');
  out = out.replace(ESCAPED_MONTH_NAME_DATE_LINE, '$1$2.$3');

  // 4. Ensure HTML comments are never backslash-escaped on disk
  out = out.replace(/\\<!--([\s\S]*?)--\\?>/g, '<!--$1-->');

  return out;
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
 * to serialized Markdown so saved files keep minimal, standard Git diffs.
 */
export function applyFileFormat(markdown: string, format: FileFormatInfo): string {
  // Normalize to LF first
  let out = markdown.replace(/\r\n/g, '\n');

  if (format.trailingNewline) {
    if (out.length > 0 && !out.endsWith('\n')) {
      out += '\n';
    }
  } else {
    out = out.replace(/\n$/, '');
  }

  if (format.eol === '\r\n') {
    out = out.replace(/\n/g, '\r\n');
  }

  return out;
}
