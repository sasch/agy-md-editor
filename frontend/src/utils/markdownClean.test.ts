import { describe, expect, it, vi } from 'vitest';

vi.mock('../components/Editor/DiagramEmbedExtension', () => ({
  preprocessDiagramEmbeds: (md: string) => md,
}));

import {
  applyFileFormat,
  cleanMarkdownOutput,
  detectFileFormat,
  escapeDateLinesOutsideFences,
  isDateText,
  preprocessBlankLines,
} from './markdownClean';

describe('markdownClean utilities', () => {
  it('detects single-line date text prefixes', () => {
    expect(isDateText('02. Dez 2026')).toBe(true);
    expect(isDateText('15. Januar 2026')).toBe(true);
    expect(isDateText('1. First item')).toBe(false);
    expect(isDateText('02. Dez 2026\nsecond line')).toBe(false);
  });

  it('escapes date lines outside fenced code blocks while leaving code fences untouched', () => {
    const input = [
      '01. Dez 2026 outside',
      '- 15. Januar 2026 task',
      '```txt',
      '01. Dez 2026 inside fence',
      '- \\[ \\] raw inside fence',
      '```',
      '05. May 2026 after fence',
    ].join('\n');

    const escaped = escapeDateLinesOutsideFences(input);
    expect(escaped).toContain('01\\. Dez 2026 outside');
    expect(escaped).toContain('- 15\\. Januar 2026 task');
    expect(escaped).toContain('01. Dez 2026 inside fence');
    expect(escaped).toContain('- \\[ \\] raw inside fence');
    expect(escaped).toContain('05\\. May 2026 after fence');

    const cleaned = cleanMarkdownOutput(escaped);
    expect(cleaned).toBe(input);
  });

  it('preserves extra blank lines between blocks and inside blockquotes', () => {
    expect(preprocessBlankLines('A\n\nB\n')).toBe('A\n\nB');
    expect(preprocessBlankLines('A\n\n\nB\n')).toBe('A\n\n<p></p>\n\nB');
    expect(preprocessBlankLines('```\n\n\n```\n')).toBe('```\n\n\n```');
  });

  it('detects and reapplies CRLF/LF and trailing newline conventions', () => {
    const crlfFmt = detectFileFormat('line1\r\nline2\r\n');
    expect(crlfFmt).toEqual({ eol: '\r\n', trailingNewline: true });
    expect(applyFileFormat('line1\nline2', crlfFmt)).toBe('line1\r\nline2\r\n');

    const lfNoTrail = detectFileFormat('line1\nline2');
    expect(lfNoTrail).toEqual({ eol: '\n', trailingNewline: false });
    expect(applyFileFormat('line1\nline2\n', lfNoTrail)).toBe('line1\nline2');
  });
});
