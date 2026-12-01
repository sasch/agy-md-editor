import { preprocessHtmlComments } from '../components/Editor/HtmlCommentExtension';

// Matches leading-zero dates (e.g. "01. Dez 2026", "05. ...") which are never real ordered lists
const LEADING_ZERO_DATE_LINE = /^(\s*0[1-9])\.(\s+)/gm;
const ESCAPED_LEADING_ZERO_DATE_LINE = /^(\s*0[1-9])\\\.(\s+)/gm;

// Matches day + German/English month name at line start (e.g. "1. Dez 2026", "15. Januar 2026", "3. May")
const MONTH_NAME_DATE_LINE =
  /^(\s*(?:0?[1-9]|[12]\d|3[01]))\.(\s+(?:Jan(?:uar|uary)?|Feb(?:ruar|ruary)?|Mär(?:z)?|Maerz|Mar(?:ch)?|Apr(?:il)?|Mai|May|Jun(?:i|e)?|Jul(?:i|y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Okt(?:ober)?|Oct(?:ober)?|Nov(?:ember)?|Dez(?:ember)?|Dec(?:ember)?)\b)/gim;
const ESCAPED_MONTH_NAME_DATE_LINE =
  /^(\s*(?:0?[1-9]|[12]\d|3[01]))\\\.(\s+(?:Jan(?:uar|uary)?|Feb(?:ruar|ruary)?|Mär(?:z)?|Maerz|Mar(?:ch)?|Apr(?:il)?|Mai|May|Jun(?:i|e)?|Jul(?:i|y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Okt(?:ober)?|Oct(?:ober)?|Nov(?:ember)?|Dez(?:ember)?|Dec(?:ember)?)\b)/gim;

/**
 * Prepares raw Markdown before feeding it into TipTap:
 * 1. Heals previously escaped empty checkboxes (`- \[ \]` -> `- [ ] `).
 * 2. Temporarily escapes date lines (`01. Dez 2026`, `15. Januar 2026`) so markdown-it
 *    does not parse them as CommonMark ordered lists.
 * 3. Preserves HTML comments (`<!-- ... -->` and escaped variants) as styled inline nodes.
 */
export function preprocessMarkdown(markdown: string): string {
  let out = markdown.replace(
    /^(\s*[-*+]\s+)\\\[([ xX])\\\](.*)$/gm,
    '$1[$2]$3'
  );
  out = out.replace(LEADING_ZERO_DATE_LINE, '$1\\.$2');
  out = out.replace(MONTH_NAME_DATE_LINE, '$1\\.$2');
  return preprocessHtmlComments(out);
}

/**
 * Cleans serialized Markdown output from TipTap so the file on disk stays
 * minimal, idiomatic, and free of editor artifacts:
 * 1. Removes blank lines inserted between consecutive task list items (`- [ ]` / `- [x]`).
 * 2. Unescapes empty checkboxes (`- \[ \]` -> `- [ ]`).
 * 3. Unescapes date lines (`01\. Dez 2026` -> `01. Dez 2026`).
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
  out = out.replace(ESCAPED_LEADING_ZERO_DATE_LINE, '$1.$2');
  out = out.replace(ESCAPED_MONTH_NAME_DATE_LINE, '$1.$2');

  // 4. Ensure HTML comments are never backslash-escaped on disk
  out = out.replace(/\\<!--([\s\S]*?)--\\?>/g, '<!--$1-->');

  return out;
}
