import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export const searchPluginKey = new PluginKey<SearchPluginState>('agySearch');

export interface SearchMatch {
  from: number;
  to: number;
}

export interface SearchPluginState {
  query: string;
  caseSensitive: boolean;
  activeIndex: number;
  matches: SearchMatch[];
  decorations: DecorationSet;
}

function findMatchesInDoc(doc: any, query: string, caseSensitive: boolean): SearchMatch[] {
  if (!query) return [];
  const matches: SearchMatch[] = [];
  const needle = caseSensitive ? query : query.toLowerCase();

  doc.descendants((node: any, pos: number) => {
    if (node.type.name === 'htmlComment') return false;
    if (!node.isText || !node.text) return true;

    const haystack: string = caseSensitive ? node.text : node.text.toLowerCase();
    let idx = haystack.indexOf(needle);
    while (idx !== -1) {
      matches.push({
        from: pos + idx,
        to: pos + idx + query.length,
      });
      idx = haystack.indexOf(needle, idx + Math.max(1, needle.length));
    }
    return true;
  });

  return matches;
}

function buildSearchState(
  doc: any,
  query: string,
  caseSensitive: boolean,
  requestedIndex: number
): SearchPluginState {
  const matches = findMatchesInDoc(doc, query, caseSensitive);
  let activeIndex = 0;
  if (matches.length > 0) {
    activeIndex = ((requestedIndex % matches.length) + matches.length) % matches.length;
  }

  const decorations =
    matches.length === 0
      ? DecorationSet.empty
      : DecorationSet.create(
          doc,
          matches.map((m, i) =>
            Decoration.inline(m.from, m.to, {
              class: i === activeIndex ? 'search-match-active' : 'search-match',
            })
          )
        );

  return {
    query,
    caseSensitive,
    activeIndex,
    matches,
    decorations,
  };
}

export const SearchHighlightExtension = Extension.create({
  name: 'agySearchHighlight',

  addProseMirrorPlugins() {
    return [
      new Plugin<SearchPluginState>({
        key: searchPluginKey,
        state: {
          init() {
            return {
              query: '',
              caseSensitive: false,
              activeIndex: 0,
              matches: [],
              decorations: DecorationSet.empty,
            };
          },
          apply(tr, prev, _oldState, newState) {
            const meta = tr.getMeta(searchPluginKey);
            if (meta) {
              const nextQuery = meta.query !== undefined ? meta.query : prev.query;
              const nextCase =
                meta.caseSensitive !== undefined ? meta.caseSensitive : prev.caseSensitive;
              const nextIdx =
                meta.activeIndex !== undefined ? meta.activeIndex : prev.activeIndex;
              return buildSearchState(newState.doc, nextQuery, nextCase, nextIdx);
            }
            if (tr.docChanged && prev.query) {
              return buildSearchState(newState.doc, prev.query, prev.caseSensitive, prev.activeIndex);
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            return searchPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});

export function scrollActiveSearchMatchIntoView(editor: any) {
  if (!editor || editor.isDestroyed) return;
  const state = searchPluginKey.getState(editor.state);
  if (!state || state.matches.length === 0) return;
  const active = state.matches[state.activeIndex];
  if (!active) return;

  try {
    const domInfo = editor.view.domAtPos(active.from);
    const el =
      domInfo.node instanceof HTMLElement
        ? domInfo.node
        : domInfo.node?.parentElement;
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch {
    // Ignore if DOM position is temporarily unavailable
  }
}
