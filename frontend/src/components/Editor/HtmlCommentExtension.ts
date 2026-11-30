import { Node, mergeAttributes } from '@tiptap/core';

/**
 * Escapes HTML attribute special characters so comment payloads survive DOM parsing verbatim.
 */
function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Converts raw or escaped Markdown HTML comments (`<!-- ... -->`, `\<!-- ... -->`,
 * `&lt;!-- ... --&gt;`) outside fenced code blocks and inline code spans into
 * `<span data-html-comment="...">comment</span>` placeholders so TipTap parses
 * them into styled, lossless inline nodes.
 */
export function preprocessHtmlComments(markdown: string): string {
  const lines = markdown.split('\n');
  let inFence = false;
  let fenceChar = '';

  const commentRegex = /(?:\\?<!--|\\?&lt;!--)([\s\S]*?)(?:--\\?>|--\\?&gt;)/g;

  return lines
    .map((line) => {
      const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
      if (fenceMatch) {
        if (!inFence) {
          inFence = true;
          fenceChar = fenceMatch[1][0];
        } else if (fenceMatch[1][0] === fenceChar) {
          inFence = false;
          fenceChar = '';
        }
        return line;
      }
      if (inFence) return line;

      // Split by inline code spans so we never touch comments inside backticks
      const parts = line.split(/(`[^`]*`)/g);
      return parts
        .map((part, idx) => {
          if (idx % 2 === 1) return part;
          return part.replace(commentRegex, (_match, inner: string) => {
            return `<span data-html-comment="${escapeAttr(inner)}">comment</span>`;
          });
        })
        .join('');
    })
    .join('\n');
}

/**
 * TipTap inline atom node for Markdown HTML comments (`<!-- ... -->`).
 * - Sync metadata like `<!-- gtid:... -->` renders as a tiny dimmed badge (full ID on hover).
 * - Regular comments render in muted green monospace.
 * - Serializes back to exact `<!-- ... -->` in Markdown with zero data loss.
 */
export const HtmlComment = Node.create({
  name: 'htmlComment',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      content: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-html-comment') || '',
        renderHTML: (attributes) => ({
          'data-html-comment': attributes.content,
        }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-html-comment]',
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const rawContent: string = node.attrs.content || '';
    const trimmed = rawContent.trim();
    const isSyncMeta = /^(gtid|id|sync|meta):/i.test(trimmed);

    if (isSyncMeta) {
      const prefix = trimmed.split(':')[0].toLowerCase();
      return [
        'span',
        mergeAttributes(HTMLAttributes, {
          class: 'md-comment-meta',
          title: `<!--${rawContent}-->`,
          contenteditable: 'false',
        }),
        prefix,
      ];
    }

    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        class: 'md-comment-normal',
        title: `HTML Comment: <!--${rawContent}-->`,
        contenteditable: 'false',
      }),
      `<!--${rawContent}-->`,
    ];
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          const content = node.attrs.content ?? '';
          state.write(`<!--${content}-->`);
        },
        parse: {
          // Handled via preprocessHtmlComments before TipTap receives markdown
        },
      },
    };
  },
});
