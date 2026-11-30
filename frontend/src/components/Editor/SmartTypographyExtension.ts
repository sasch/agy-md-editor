import { Extension, InputRule } from '@tiptap/core';

export interface SmartTypographyOptions {
  getEnabled: () => boolean;
}

/**
 * Checks whether the cursor is currently inside an unclosed HTML comment (`<!-- ...`)
 * on the same textblock so we never replace `-->` when closing a comment.
 */
function isInsideOpenHtmlComment(state: any, pos: number): boolean {
  const $pos = state.doc.resolve(pos);
  const textBefore = $pos.parent.textBetween(0, $pos.parentOffset, undefined, '\ufffc');
  const lastOpen = textBefore.lastIndexOf('<!--');
  if (lastOpen === -1) return false;
  const lastClose = textBefore.lastIndexOf('-->');
  return lastOpen > lastClose;
}

function makeSpaceRule(
  find: RegExp,
  replacement: string,
  getEnabled: () => boolean
): InputRule {
  return new InputRule({
    find,
    handler: ({ state, range, match }) => {
      if (!getEnabled()) return null;
      if (isInsideOpenHtmlComment(state, range.from)) return null;

      const token = match[1];
      if (!token) return null;

      // Replace only the matched token + the typed trailing space (preserve leading space)
      const replaceFrom = range.to - token.length - 1;
      state.tr.insertText(`${replacement} `, replaceFrom, range.to);
    },
  });
}

/**
 * TipTap extension for Space-triggered smart typography replacements in WYSIWYG mode.
 * - Undoable with Ctrl+Z
 * - Automatically skipped in code blocks, inline code, and open HTML comments
 * - Preserves start-of-line `---` horizontal rules
 */
export const SmartTypographyExtension = Extension.create<SmartTypographyOptions>({
  name: 'smartTypography',

  addOptions() {
    return {
      getEnabled: () => true,
    };
  },

  addInputRules() {
    const getEnabled = this.options.getEnabled;

    return [
      // Arrows (longest patterns first)
      makeSpaceRule(/(?:^|\s)(<-->|<->) $/, '↔', getEnabled),
      makeSpaceRule(/(?:^|\s)(<=>) $/, '⇔', getEnabled),
      makeSpaceRule(/(?:^|\s)(-->|->) $/, '→', getEnabled),
      makeSpaceRule(/(?:^|\s)(<--|<-) $/, '←', getEnabled),
      makeSpaceRule(/(?:^|\s)(=>) $/, '⇒', getEnabled),

      // Math & Comparisons
      makeSpaceRule(/(?:^|\s)(>=) $/, '≥', getEnabled),
      makeSpaceRule(/(?:^|\s)(<=) $/, '≤', getEnabled),
      makeSpaceRule(/(?:^|\s)(!=) $/, '≠', getEnabled),
      makeSpaceRule(/(?:^|\s)(~=) $/, '≈', getEnabled),
      makeSpaceRule(/(?:^|\s)(\+\/-|\+-) $/, '±', getEnabled),

      // Multiplication sign between numbers: `1920x1080 ` -> `1920×1080 `, `4 x 5 ` -> `4 × 5 `
      new InputRule({
        find: /(\d+)x(\d+) $/,
        handler: ({ state, range, match }) => {
          if (!getEnabled()) return null;
          if (isInsideOpenHtmlComment(state, range.from)) return null;
          state.tr.insertText(`${match[1]}×${match[2]} `, range.from, range.to);
        },
      }),
      new InputRule({
        find: /(\d+) x (\d+) $/,
        handler: ({ state, range, match }) => {
          if (!getEnabled()) return null;
          if (isInsideOpenHtmlComment(state, range.from)) return null;
          state.tr.insertText(`${match[1]} × ${match[2]} `, range.from, range.to);
        },
      }),

      // Dashes & Ellipsis (`---` only mid-line so start-of-line horizontal rules stay intact)
      makeSpaceRule(/\S\s+(---) $/, '—', getEnabled),
      makeSpaceRule(/(?:^|\s)(--) $/, '–', getEnabled),
      makeSpaceRule(/(\.\.\.) $/, '…', getEnabled),

      // Common Symbols & Fractions
      makeSpaceRule(/(?:^|\s)(\(c\)) $/i, '©', getEnabled),
      makeSpaceRule(/(?:^|\s)(\(r\)) $/i, '®', getEnabled),
      makeSpaceRule(/(?:^|\s)(\(tm\)) $/i, '™', getEnabled),
      makeSpaceRule(/(?:^|\s)(1\/2) $/, '½', getEnabled),
      makeSpaceRule(/(?:^|\s)(1\/4) $/, '¼', getEnabled),
      makeSpaceRule(/(?:^|\s)(3\/4) $/, '¾', getEnabled),
    ];
  },
});
