import { preprocessHtmlComments } from '../components/Editor/HtmlCommentExtension';

/**
 * Prepares raw Markdown before feeding it into TipTap:
 * 1. Heals previously escaped empty checkboxes (`- \[ \]` -> `- [ ] `).
 * 2. Preserves HTML comments (`<!-- ... -->` and escaped variants) as styled inline nodes.
 */
export function preprocessMarkdown(markdown: string): string {
  const healedCheckboxes = markdown.replace(
    /^(\s*[-*+]\s+)\\\[([ xX])\\\](.*)$/gm,
    '$1[$2]$3'
  );
  return preprocessHtmlComments(healedCheckboxes);
}

/**
 * Cleans serialized Markdown output from TipTap so the file on disk stays
 * minimal, idiomatic, and free of editor artifacts:
 * 1. Removes blank lines inserted between consecutive task list items (`- [ ]` / `- [x]`).
 * 2. Unescapes empty checkboxes (`- \[ \]` -> `- [ ]`).
 * 3. Unescapes any accidentally escaped HTML comments (`\<!--` -> `<!--`).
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

  // 3. Ensure HTML comments are never backslash-escaped on disk
  out = out.replace(/\\<!--([\s\S]*?)--\\?>/g, '<!--$1-->');

  return out;
}
