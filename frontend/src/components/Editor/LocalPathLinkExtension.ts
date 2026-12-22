import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { findLocalPathsInText } from '../../utils/localLinks';

const localPathPluginKey = new PluginKey('localPathLinks');

function isSafeMarkdownLink(url: string): boolean {
  const str = url.trim().toLowerCase().replace(/\s+/g, '');
  if (/^(vbscript|javascript):/.test(str)) {
    return false;
  }
  if (/^data:/.test(str)) {
    return /^data:image\/(gif|png|jpeg|webp);/.test(str);
  }
  return true;
}

/**
 * 1. Overrides markdown-it's validateLink so `file://` links (which markdown-it rejects by default)
 *    are parsed and preserved in WYSIWYG mode while still blocking javascript:, vbscript:, and unsafe data: URIs.
 * 2. Decorates bare local Windows/UNC paths and `file://` URIs in prose as clickable links without
 *    mutating untouched Markdown files on disk.
 */
export const LocalPathLinkExtension = Extension.create({
  name: 'localPathLinks',

  addStorage() {
    return {
      markdown: {
        parse: {
          setup(md: any) {
            md.validateLink = isSafeMarkdownLink;
          },
        },
      },
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: localPathPluginKey,
        props: {
          decorations(state) {
            const decorations: Decoration[] = [];

            state.doc.descendants((node, pos) => {
              if (node.type.name === 'codeBlock' || node.type.name === 'mermaidCodeBlock') {
                return false;
              }
              if (!node.isText || !node.text) {
                return true;
              }
              const hasLinkOrCode = node.marks.some(
                (m) => m.type.name === 'link' || m.type.name === 'code'
              );
              if (hasLinkOrCode) {
                return false;
              }

              const matches = findLocalPathsInText(node.text);
              for (const m of matches) {
                decorations.push(
                  Decoration.inline(pos + m.from, pos + m.to, {
                    class: 'text-sky-400 underline cursor-pointer hover:text-sky-300',
                    'data-local-path': m.raw,
                  })
                );
              }
              return false;
            });

            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});
