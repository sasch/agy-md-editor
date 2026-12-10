import { describe, expect, it } from 'vitest';
import { computeRelativeLink, encodeMarkdownPath, resolveRelativePath } from './path';

describe('path utilities', () => {
  it('resolves relative, nested, and parent paths cleanly', () => {
    expect(resolveRelativePath('docs/guide.md', 'intro.md')).toBe('docs/intro.md');
    expect(resolveRelativePath('docs/sub/guide.md', '../intro.md')).toBe('docs/intro.md');
    expect(resolveRelativePath('docs/guide.md', '/root/note.md')).toBe('root/note.md');
    expect(resolveRelativePath('docs/guide.md', 'My%20Note.md')).toBe('docs/My Note.md');
  });

  it('does not throw on malformed percent-encoding or literal % filenames', () => {
    expect(resolveRelativePath('docs/guide.md', '100%_report.md')).toBe('docs/100%_report.md');
    expect(resolveRelativePath('docs/guide.md', '100%25_report.md')).toBe('docs/100%_report.md');
    expect(resolveRelativePath('docs/guide.md', '%ZZ_broken.md')).toBe('docs/%ZZ_broken.md');
  });

  it('keeps external URLs untouched', () => {
    expect(resolveRelativePath('a.md', 'https://example.com/foo')).toBe('https://example.com/foo');
    expect(resolveRelativePath('a.md', 'mailto:test@example.com')).toBe('mailto:test@example.com');
  });

  it('encodes spaces, #, ?, and % per segment in computeRelativeLink', () => {
    expect(computeRelativeLink('docs/a.md', 'docs/C# Notes?.md')).toBe('C%23%20Notes%3F.md');
    expect(computeRelativeLink('docs/a.md', 'notes/100% Done (v1).md')).toBe('../notes/100%25%20Done%20(v1).md');
    expect(encodeMarkdownPath('a/b/foo@bar.md')).toBe('a/b/foo@bar.md');
  });
});
