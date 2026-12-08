import { Extension } from '@tiptap/core';
import Paragraph from '@tiptap/extension-paragraph';
import { preprocessBlankLines } from '../../utils/markdownClean';

function patchInlinePasteParser(editor: any) {
  const parser = editor?.storage?.markdown?.parser;
  if (parser && typeof parser.parse === 'function' && !parser.__agyBlankLinesPatched) {
    const originalParse = parser.parse.bind(parser);
    parser.parse = (content: unknown, options?: { inline?: boolean }) => {
      if (
        typeof content === 'string' &&
        options?.inline &&
        /\r?\n[ \t]*\r?\n/.test(content)
      ) {
        return originalParse(preprocessBlankLines(content), options);
      }
      return originalParse(content, options);
    };
    parser.__agyBlankLinesPatched = true;
  }
}

// Runs right after tiptap-markdown's onBeforeCreate (priority 50) without altering Paragraph's priority (1000)
const BlankLinePasteHelper = Extension.create({
  name: 'blankLinePasteHelper',
  priority: 10,
  onBeforeCreate() {
    patchInlinePasteParser(this.editor);
  },
  onCreate() {
    patchInlinePasteParser(this.editor);
  },
});

/**
 * Extends TipTap's Paragraph node so empty paragraphs serialize back to plain
 * `\n` blank lines instead of being dropped by prosemirror-markdown:
 * - Between blocks: 1 empty `<p></p>` adds 1 extra blank line (`\n\n\n`).
 * - At start/end of document or blockquote: each empty `<p></p>` adds 1 blank line.
 * - Inside table cells, sole paragraphs of empty list/task items, or a single-paragraph
 *   empty document: uses standard serialization without injecting stray newlines.
 */
export const BlankLineParagraph = Paragraph.extend({
  addExtensions() {
    return [BlankLinePasteHelper];
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any, parent: any, _index: number) {
          if (node.childCount === 0) {
            const parentName = parent?.type?.name;

            if (
              state.inTable ||
              ((parentName === 'listItem' || parentName === 'taskItem') &&
                parent.childCount === 1) ||
              (parentName === 'doc' && parent.childCount === 1)
            ) {
              state.renderInline(node);
              state.closeBlock(node);
              return;
            }

            const delimMin = state.delim.replace(/\s+$/, '');

            if (state.closed) {
              // Close the previous block's line (if not already at blank), emit one
              // blank line for this empty paragraph, and mark this node closed so a
              // subsequent block adds the normal paragraph break newline.
              state.flushClose(1);
              state.append(delimMin + '\n');
              state.closeBlock(node);
            } else {
              // Leading empty paragraph (top of doc or start of blockquote): emit one
              // blank line without marking `closed`, so the first non-empty block starts
              // on the very next line.
              if (state.atBlank()) {
                state.append(delimMin + '\n');
              } else {
                // Inside wrapBlock (e.g. blockquote wrote `> ` onto the current line)
                state.out = state.out.replace(/[ \t]+$/, '');
                state.append('\n');
              }
            }
            return;
          }

          state.renderInline(node);
          state.closeBlock(node);
        },
        parse: {
          // Empty paragraphs are created from extra blank lines via preprocessBlankLines
        },
      },
    };
  },
});
