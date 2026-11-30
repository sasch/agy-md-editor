import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { spellchecker, SpellcheckMode } from '../../utils/spellchecker';

export const spellcheckPluginKey = new PluginKey('agySpellcheck');

// Matches Unicode words (including German umlauts äöüßÄÖÜ) and contractions/hyphenated words
const WORD_REGEX = /\p{L}+(?:['’-]\p{L}+)*/gu;
const URL_REGEX = /https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+/g;
const LITERAL_COMMENT_REGEX = /<!--([\s\S]*?)-->/g;

export interface SpellcheckOptions {
  getMode: () => SpellcheckMode;
}

function buildSpellDecorations(doc: any, mode: SpellcheckMode): DecorationSet {
  if (mode === 'off' || !spellchecker.isReady()) {
    return DecorationSet.empty;
  }

  const decorations: Decoration[] = [];

  doc.descendants((node: any, pos: number) => {
    // Skip code blocks and HTML comment atoms completely
    if (node.type.name === 'codeBlock' || node.type.name === 'htmlComment') {
      return false;
    }

    if (!node.isText || !node.text) {
      return true;
    }

    // Skip text nodes that have inline code or link marks
    if (
      node.marks &&
      node.marks.some((m: any) => m.type.name === 'code' || m.type.name === 'link')
    ) {
      return false;
    }

    const text: string = node.text;

    // Collect URL/email and literal HTML comment spans to ignore during spellcheck
    const ignoredRanges: Array<[number, number]> = [];
    URL_REGEX.lastIndex = 0;
    let urlMatch: RegExpExecArray | null;
    while ((urlMatch = URL_REGEX.exec(text)) !== null) {
      ignoredRanges.push([urlMatch.index, urlMatch.index + urlMatch[0].length]);
    }

    LITERAL_COMMENT_REGEX.lastIndex = 0;
    let commentMatch: RegExpExecArray | null;
    while ((commentMatch = LITERAL_COMMENT_REGEX.exec(text)) !== null) {
      const cStart = commentMatch.index;
      const cEnd = cStart + commentMatch[0].length;
      ignoredRanges.push([cStart, cEnd]);
      const inner = (commentMatch[1] || '').trim();
      const isMeta = /^(gtid|id|sync|meta):/i.test(inner);
      decorations.push(
        Decoration.inline(pos + cStart, pos + cEnd, {
          class: isMeta ? 'md-comment-meta' : 'md-comment-normal',
        })
      );
    }

    WORD_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = WORD_REGEX.exec(text)) !== null) {
      const word = match[0];
      const startOffset = match.index;
      const endOffset = startOffset + word.length;

      // Skip if word overlaps a URL or email
      if (ignoredRanges.some(([uStart, uEnd]) => startOffset >= uStart && endOffset <= uEnd)) {
        continue;
      }

      if (!spellchecker.checkWord(word, mode)) {
        const from = pos + startOffset;
        const to = pos + endOffset;
        decorations.push(
          Decoration.inline(from, to, {
            class: 'spell-error',
            'data-spell-word': word,
            'data-spell-from': String(from),
            'data-spell-to': String(to),
          })
        );
      }
    }

    return true;
  });

  return DecorationSet.create(doc, decorations);
}

export const SpellcheckExtension = Extension.create<SpellcheckOptions>({
  name: 'agySpellcheck',

  addOptions() {
    return {
      getMode: () => 'both',
    };
  },

  addProseMirrorPlugins() {
    const getMode = this.options.getMode;

    return [
      new Plugin({
        key: spellcheckPluginKey,
        state: {
          init(_, state) {
            return buildSpellDecorations(state.doc, getMode());
          },
          apply(tr, oldDecorations, _oldState, newState) {
            const meta = tr.getMeta(spellcheckPluginKey);
            if (tr.docChanged || meta?.refresh) {
              return buildSpellDecorations(newState.doc, getMode());
            }
            return oldDecorations;
          },
        },
        props: {
          decorations(state) {
            return spellcheckPluginKey.getState(state);
          },
        },
      }),
    ];
  },
});
