import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { resolveRelativePath } from '../../utils/path';
import { isPersonPath } from '../../utils/peopleUtils';

export const PERSON_MENTION_REFRESH_META = 'refreshPersonMentions';

export interface PersonMentionOptions {
  getCurrentFilePath: () => string;
  getPeopleFolder: () => string;
}

const personMentionPluginKey = new PluginKey<DecorationSet>('personMentionDecoration');

function stripQueryAndHash(href: string): string {
  const idx = href.search(/[?#]/);
  return idx === -1 ? href : href.slice(0, idx);
}

function buildPersonDecorations(
  doc: ProseMirrorNode,
  currentFilePath: string,
  peopleFolder: string
): DecorationSet {
  const decorations: Decoration[] = [];

  doc.descendants((node, pos) => {
    if (!node.isText || !node.marks || node.marks.length === 0) return;

    const linkMark = node.marks.find((m) => m.type.name === 'link');
    if (!linkMark) return;

    const rawHref = typeof linkMark.attrs?.href === 'string' ? linkMark.attrs.href : '';
    if (!rawHref) return;
    if (
      rawHref.startsWith('http://') ||
      rawHref.startsWith('https://') ||
      rawHref.startsWith('mailto:') ||
      rawHref.startsWith('#')
    ) {
      return;
    }

    const cleanHref = stripQueryAndHash(rawHref);
    if (!cleanHref) return;

    const fromPath =
      currentFilePath && !currentFilePath.startsWith('untitled-')
        ? currentFilePath
        : 'untitled.md';
    const resolved = resolveRelativePath(fromPath, cleanHref);

    if (isPersonPath(resolved, peopleFolder)) {
      decorations.push(
        Decoration.inline(pos, pos + node.nodeSize, {
          class: 'md-person-mention',
          'data-person-path': resolved,
        })
      );
    }
  });

  return DecorationSet.create(doc, decorations);
}

/**
 * TipTap extension that decorates standard Markdown links pointing to the workspace's
 * People folder with a distinct `.md-person-mention` pill class without altering
 * ProseMirror link marks or Markdown serialization.
 */
export const PersonMentionExtension = Extension.create<PersonMentionOptions>({
  name: 'personMentionDecoration',

  addOptions() {
    return {
      getCurrentFilePath: () => '',
      getPeopleFolder: () => 'People',
    };
  },

  addProseMirrorPlugins() {
    const getCurrentFilePath = this.options.getCurrentFilePath;
    const getPeopleFolder = this.options.getPeopleFolder;

    return [
      new Plugin<DecorationSet>({
        key: personMentionPluginKey,
        state: {
          init(_config, state) {
            return buildPersonDecorations(
              state.doc,
              getCurrentFilePath(),
              getPeopleFolder()
            );
          },
          apply(tr, prev, _oldState, newState) {
            if (tr.docChanged || tr.getMeta(PERSON_MENTION_REFRESH_META)) {
              return buildPersonDecorations(
                newState.doc,
                getCurrentFilePath(),
                getPeopleFolder()
              );
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            return this.getState(state) ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});
