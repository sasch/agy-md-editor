import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, EditorView } from '@tiptap/pm/view';

export const headingFoldPluginKey = new PluginKey<HeadingFoldState>('agyHeadingFold');

export interface HeadingFoldState {
  foldedKeys: Set<string>;
  allHeadingKeys: string[];
  decorations: DecorationSet;
}

export interface HeadingFoldOptions {
  getStorageKey: () => string;
  onFoldStateChange?: (summary: { total: number; folded: number }) => void;
}

function loadFoldedKeys(storageKey: string): Set<string> {
  if (!storageKey) return new Set();
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((k) => typeof k === 'string'));
      }
    }
  } catch (err) {
    console.warn('Failed to load folded headings from localStorage', err);
  }
  return new Set();
}

function saveFoldedKeys(storageKey: string, keys: Set<string>) {
  if (!storageKey) return;
  try {
    if (keys.size === 0) {
      localStorage.removeItem(storageKey);
    } else {
      localStorage.setItem(storageKey, JSON.stringify(Array.from(keys)));
    }
  } catch (err) {
    console.warn('Failed to save folded headings to localStorage', err);
  }
}

function buildFoldDecorations(
  doc: any,
  foldedKeys: Set<string>,
  getView: () => EditorView | null,
  storageKey: string
): { decorations: DecorationSet; allHeadingKeys: string[] } {
  const decorations: Decoration[] = [];
  const allHeadingKeys: string[] = [];
  const seenCounts = new Map<string, number>();

  let activeFoldLevel: number | null = null;

  doc.forEach((node: any, offset: number) => {
    if (node.type.name === 'heading') {
      const level: number = node.attrs.level || 1;
      const baseKey = `${level}:${(node.textContent || '').trim()}`;
      const count = seenCounts.get(baseKey) || 0;
      seenCounts.set(baseKey, count + 1);
      const key = `${baseKey}:${count}`;
      allHeadingKeys.push(key);

      // Inside a folded parent heading of higher rank (smaller level number)
      if (activeFoldLevel !== null && level > activeFoldLevel) {
        decorations.push(
          Decoration.node(offset, offset + node.nodeSize, {
            class: 'heading-folded-hidden',
          })
        );
        return;
      }

      // Exited any previous folded section
      activeFoldLevel = null;
      const isFolded = foldedKeys.has(key);
      if (isFolded) {
        activeFoldLevel = level;
      }

      decorations.push(
        Decoration.node(offset, offset + node.nodeSize, {
          class: isFolded ? 'heading-foldable heading-is-folded' : 'heading-foldable',
        })
      );

      // Left-margin toggle chevron widget (Obsidian-style)
      decorations.push(
        Decoration.widget(
          offset + 1,
          () => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = isFolded
              ? 'heading-fold-chevron heading-fold-chevron-folded'
              : 'heading-fold-chevron';
            btn.title = isFolded ? 'Expand chapter' : 'Collapse chapter';
            btn.setAttribute('contenteditable', 'false');
            btn.textContent = isFolded ? '▸' : '▾';
            btn.onmousedown = (e) => {
              e.preventDefault();
              e.stopPropagation();
            };
            btn.onclick = (e) => {
              e.preventDefault();
              e.stopPropagation();
              const view = getView();
              if (!view) return;
              const current = headingFoldPluginKey.getState(view.state);
              const next = new Set(current?.foldedKeys ?? []);
              if (next.has(key)) {
                next.delete(key);
              } else {
                next.add(key);
              }
              saveFoldedKeys(storageKey, next);
              view.dispatch(
                view.state.tr.setMeta(headingFoldPluginKey, { foldedKeys: next })
              );
            };
            return btn;
          },
          { side: -1, key: `fold-btn-${key}-${isFolded ? '1' : '0'}` }
        )
      );

      // Subtle "..." indicator pill when collapsed
      if (isFolded) {
        decorations.push(
          Decoration.widget(
            offset + node.nodeSize - 1,
            () => {
              const pill = document.createElement('span');
              pill.className = 'heading-fold-ellipsis';
              pill.title = 'Click to expand collapsed chapter';
              pill.setAttribute('contenteditable', 'false');
              pill.textContent = '…';
              pill.onmousedown = (e) => {
                e.preventDefault();
                e.stopPropagation();
              };
              pill.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                const view = getView();
                if (!view) return;
                const current = headingFoldPluginKey.getState(view.state);
                const next = new Set(current?.foldedKeys ?? []);
                next.delete(key);
                saveFoldedKeys(storageKey, next);
                view.dispatch(
                  view.state.tr.setMeta(headingFoldPluginKey, { foldedKeys: next })
                );
              };
              return pill;
            },
            { side: 1, key: `fold-pill-${key}` }
          )
        );
      }
    } else if (activeFoldLevel !== null) {
      decorations.push(
        Decoration.node(offset, offset + node.nodeSize, {
          class: 'heading-folded-hidden',
        })
      );
    }
  });

  return {
    decorations: DecorationSet.create(doc, decorations),
    allHeadingKeys,
  };
}

export const HeadingFoldExtension = Extension.create<HeadingFoldOptions>({
  name: 'agyHeadingFold',

  addOptions() {
    return {
      getStorageKey: () => '',
      onFoldStateChange: undefined,
    };
  },

  addProseMirrorPlugins() {
    const getStorageKey = this.options.getStorageKey;
    const onFoldStateChange = this.options.onFoldStateChange;
    let currentView: EditorView | null = null;

    return [
      new Plugin<HeadingFoldState>({
        key: headingFoldPluginKey,
        view(editorView) {
          currentView = editorView;
          const st = headingFoldPluginKey.getState(editorView.state);
          if (st && onFoldStateChange) {
            onFoldStateChange({
              total: st.allHeadingKeys.length,
              folded: st.allHeadingKeys.filter((k) => st.foldedKeys.has(k)).length,
            });
          }
          return {
            destroy() {
              currentView = null;
            },
          };
        },
        state: {
          init(_, state) {
            const storageKey = getStorageKey();
            const foldedKeys = loadFoldedKeys(storageKey);
            const { decorations, allHeadingKeys } = buildFoldDecorations(
              state.doc,
              foldedKeys,
              () => currentView,
              storageKey
            );
            return { foldedKeys, allHeadingKeys, decorations };
          },
          apply(tr, prev, _oldState, newState) {
            const meta = tr.getMeta(headingFoldPluginKey);
            if (meta || tr.docChanged) {
              const storageKey = getStorageKey();
              const nextKeys: Set<string> = meta?.reload
                ? loadFoldedKeys(storageKey)
                : meta?.foldedKeys ?? prev.foldedKeys;

              const { decorations, allHeadingKeys } = buildFoldDecorations(
                newState.doc,
                nextKeys,
                () => currentView,
                storageKey
              );

              if (onFoldStateChange) {
                onFoldStateChange({
                  total: allHeadingKeys.length,
                  folded: allHeadingKeys.filter((k) => nextKeys.has(k)).length,
                });
              }

              return { foldedKeys: nextKeys, allHeadingKeys, decorations };
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            return headingFoldPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});

export function foldAllHeadings(editor: any, storageKey: string) {
  if (!editor || editor.isDestroyed) return;
  const st = headingFoldPluginKey.getState(editor.state);
  if (!st) return;
  const next = new Set(st.allHeadingKeys);
  saveFoldedKeys(storageKey, next);
  editor.view.dispatch(
    editor.state.tr.setMeta(headingFoldPluginKey, { foldedKeys: next })
  );
}

export function unfoldAllHeadings(editor: any, storageKey: string) {
  if (!editor || editor.isDestroyed) return;
  const next = new Set<string>();
  saveFoldedKeys(storageKey, next);
  editor.view.dispatch(
    editor.state.tr.setMeta(headingFoldPluginKey, { foldedKeys: next })
  );
}

/**
 * Unfolds any collapsed ancestor heading that hides `targetPos` (e.g. when Ctrl+F jumps to a match).
 */
export function unfoldHeadingContainingPos(editor: any, targetPos: number, storageKey: string) {
  if (!editor || editor.isDestroyed) return;
  const st = headingFoldPluginKey.getState(editor.state);
  if (!st || st.foldedKeys.size === 0) return;

  const seenCounts = new Map<string, number>();
  const activeFoldStack: Array<{ level: number; key: string }> = [];
  let keysToUnfold: string[] = [];

  editor.state.doc.forEach((node: any, offset: number) => {
    const end = offset + node.nodeSize;
    if (node.type.name === 'heading') {
      const level: number = node.attrs.level || 1;
      const baseKey = `${level}:${(node.textContent || '').trim()}`;
      const count = seenCounts.get(baseKey) || 0;
      seenCounts.set(baseKey, count + 1);
      const key = `${baseKey}:${count}`;

      while (
        activeFoldStack.length > 0 &&
        activeFoldStack[activeFoldStack.length - 1].level >= level
      ) {
        activeFoldStack.pop();
      }

      if (targetPos >= offset && targetPos <= end && activeFoldStack.length > 0) {
        keysToUnfold = activeFoldStack.map((item) => item.key);
      }

      if (st.foldedKeys.has(key)) {
        activeFoldStack.push({ level, key });
      }
    } else if (targetPos >= offset && targetPos <= end && activeFoldStack.length > 0) {
      keysToUnfold = activeFoldStack.map((item) => item.key);
    }
  });

  if (keysToUnfold.length > 0) {
    const next = new Set(st.foldedKeys);
    keysToUnfold.forEach((k) => next.delete(k));
    saveFoldedKeys(storageKey, next);
    editor.view.dispatch(
      editor.state.tr.setMeta(headingFoldPluginKey, { foldedKeys: next })
    );
  }
}
