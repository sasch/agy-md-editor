import { describe, expect, it } from 'vitest';
import { preprocessHtmlComments } from './HtmlCommentExtension';

describe('preprocessHtmlComments', () => {
  it('wraps single-line and multiline HTML comments while keeping code untouched', () => {
    const input = [
      'Hello <!-- gtid:abc123 --> world',
      '<!--',
      'multiline note',
      'line 2',
      '-->',
      'Inline `<!-- keep-inline -->` code',
      '```html',
      '<!-- keep-fenced -->',
      '```',
    ].join('\n');

    const out = preprocessHtmlComments(input);
    expect(out).toContain('<span data-html-comment=" gtid:abc123 ">comment</span>');
    expect(out).toContain('<span data-html-comment="&#10;multiline note&#10;line 2&#10;">comment</span>');
    expect(out).toContain('Inline `<!-- keep-inline -->` code');
    expect(out).toContain('```html\n<!-- keep-fenced -->\n```');
  });
});
