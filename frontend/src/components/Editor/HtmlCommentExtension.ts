import { Node, mergeAttributes } from '@tiptap/core';

/**
 * Escapes HTML attribute special characters so comment payloads survive DOM parsing verbatim.
 */
function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r/g, '&#13;')
    .replace(/\n/g, '&#10;');
}

const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const COMMENT_REGEX = /(?:\\?<!--|\\?&lt;!--)([\s\S]*?)(?:--\\?>|--\\?&gt;)/g;

function replaceCommentsInChunk(chunk: string): string {
  // Split by inline code spans (single or multi-backtick) so comments inside code stay untouched
  const parts = chunk.split(/(`+[^`]*`+)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      return part.replace(COMMENT_REGEX, (_match, inner: string) => {
        return `<span data-html-comment="${escapeAttr(inner)}">comment</span>`;
      });
    })
    .join('');
}

/**
 * Converts raw or escaped Markdown HTML comments (single-line or multiline
 * `<!-- ... -->`, `\<!-- ... -->`, `&lt;!-- ... --&gt;`) outside fenced code
 * blocks and inline code spans into `<span data-html-comment="...">comment</span>`
 * placeholders so TipTap parses them into styled, lossless inline nodes.
 */
export function preprocessHtmlComments(markdown: string): string {
  const lines = markdown.split('\n');
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  const out: string[] = [];
  let nonFenceBuf: string[] = [];

  const flushNonFence = () => {
    if (nonFenceBuf.length === 0) return;
    out.push(replaceCommentsInChunk(nonFenceBuf.join('\n')));
    nonFenceBuf = [];
  };

  for (const line of lines) {
    if (inFence) {
      out.push(line);
      const closeRe = new RegExp(`^ {0,3}${fenceChar === '`' ? '`' : '~'}{${fenceLen},}[ \\t]*$`);
      if (closeRe.test(line)) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      continue;
    }

    const fenceOpen = line.match(FENCE_OPEN_RE);
    if (fenceOpen) {
      const marker = fenceOpen[1];
      const info = fenceOpen[2] || '';
      if (marker[0] !== '`' || !info.includes('`')) {
        flushNonFence();
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
        out.push(line);
        continue;
      }
    }

    nonFenceBuf.push(line);
  }

  flushNonFence();
  return out.join('\n');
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
