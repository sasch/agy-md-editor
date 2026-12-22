import { describe, expect, it } from 'vitest';
import {
  stripSurroundingQuotes,
  isWebUrl,
  isWindowsDrivePath,
  isUncPath,
  isFileUri,
  isPosixAbsolutePath,
  isAbsoluteLocalTarget,
  localPathToFileUri,
  fileUriToDisplayPath,
  tryRelativizeLocalPathToWorkspace,
  extractLocalFileName,
  buildLocalLinkInsertion,
  isAllowedTipTapLinkUri,
  findLocalPathsInText,
} from './localLinks';

const ISSUE_19_PATH =
  'G:\\Shared drives\\1 SL intern\\Zettelkasten_Roche\\30_Resources\\Knowledge\\Workday_Ziele_Vergleich_2026_2027.html';

describe('localLinks', () => {
  it('strips matching surrounding quotes and angle brackets', () => {
    expect(stripSurroundingQuotes(`"${ISSUE_19_PATH}"`)).toBe(ISSUE_19_PATH);
    expect(stripSurroundingQuotes(`'${ISSUE_19_PATH}'`)).toBe(ISSUE_19_PATH);
    expect(stripSurroundingQuotes(`<${ISSUE_19_PATH}>`)).toBe(ISSUE_19_PATH);
    expect(stripSurroundingQuotes(`  ${ISSUE_19_PATH}  `)).toBe(ISSUE_19_PATH);
  });

  it('classifies web URLs, Windows paths, UNC paths, POSIX paths, and file:// URIs', () => {
    expect(isWebUrl('https://example.com')).toBe(true);
    expect(isWebUrl('mailto:a@b.de')).toBe(true);
    expect(isWebUrl('www.example.com')).toBe(true);
    expect(isWebUrl(ISSUE_19_PATH)).toBe(false);

    expect(isWindowsDrivePath(ISSUE_19_PATH)).toBe(true);
    expect(isWindowsDrivePath('G:/Shared drives/file.html')).toBe(true);
    expect(isWindowsDrivePath('relative/path.md')).toBe(false);

    expect(isUncPath('\\\\fileserver\\share\\doc.pdf')).toBe(true);
    expect(isUncPath('\\\\onlyhost')).toBe(false);

    expect(isFileUri('file:///G:/Shared%20drives/doc.html')).toBe(true);
    expect(isPosixAbsolutePath('/home/sasch/notes/doc.html')).toBe(true);
    expect(isPosixAbsolutePath('/foo')).toBe(false);

    expect(isAbsoluteLocalTarget(`"${ISSUE_19_PATH}"`)).toBe(true);
    expect(isAbsoluteLocalTarget('\\\\server\\share\\report.pdf')).toBe(true);
    expect(isAbsoluteLocalTarget('file:///tmp/test.html')).toBe(true);
    expect(isAbsoluteLocalTarget('/home/sasch/report.pdf')).toBe(true);
    expect(isAbsoluteLocalTarget('docs/note.md')).toBe(false);
  });

  it('converts local paths to file:// URIs and back to readable paths', () => {
    const uri = localPathToFileUri(ISSUE_19_PATH);
    expect(uri).toBe(
      'file:///G:/Shared%20drives/1%20SL%20intern/Zettelkasten_Roche/30_Resources/Knowledge/Workday_Ziele_Vergleich_2026_2027.html'
    );
    expect(fileUriToDisplayPath(uri)).toBe(ISSUE_19_PATH);

    const uncUri = localPathToFileUri('\\\\fileserver\\Shared Docs\\Plan #1.pdf');
    expect(uncUri).toBe('file://fileserver/Shared%20Docs/Plan%20%231.pdf');
    expect(fileUriToDisplayPath(uncUri)).toBe('\\\\fileserver\\Shared Docs\\Plan #1.pdf');

    const posixUri = localPathToFileUri('/home/sasch/my docs/page 1.html');
    expect(posixUri).toBe('file:///home/sasch/my%20docs/page%201.html');
    expect(fileUriToDisplayPath(posixUri)).toBe('/home/sasch/my docs/page 1.html');
    expect(fileUriToDisplayPath('file:///home/sasch/page.html#top')).toBe('/home/sasch/page.html');
  });

  it('relativizes paths strictly inside the workspace and rejects sibling prefixes', () => {
    const ws = 'G:\\Shared drives\\1 SL intern\\Zettelkasten_Roche';
    expect(tryRelativizeLocalPathToWorkspace(ISSUE_19_PATH, ws)).toBe(
      '30_Resources/Knowledge/Workday_Ziele_Vergleich_2026_2027.html'
    );
    expect(
      tryRelativizeLocalPathToWorkspace(localPathToFileUri(ISSUE_19_PATH), ws.toLowerCase())
    ).toBe('30_Resources/Knowledge/Workday_Ziele_Vergleich_2026_2027.html');
    expect(
      tryRelativizeLocalPathToWorkspace(
        'G:\\Shared drives\\1 SL intern\\Zettelkasten_Roche_Backup\\foo.html',
        ws
      )
    ).toBeNull();
    expect(
      tryRelativizeLocalPathToWorkspace('/home/sasch/notes-extra/a.md', '/home/sasch/notes')
    ).toBeNull();
  });

  it('builds workspace-relative links when inside workspace and file:// URIs when outside', () => {
    const ws = 'G:\\Shared drives\\1 SL intern\\Zettelkasten_Roche';
    const inside = buildLocalLinkInsertion(
      ISSUE_19_PATH,
      ws,
      '20_Projects/Plan.md'
    );
    expect(inside).toEqual({
      label: 'Workday_Ziele_Vergleich_2026_2027.html',
      href: '../30_Resources/Knowledge/Workday_Ziele_Vergleich_2026_2027.html',
      isWorkspaceRelative: true,
      displayPath: '30_Resources/Knowledge/Workday_Ziele_Vergleich_2026_2027.html',
    });

    const outside = buildLocalLinkInsertion(
      'C:\\Temp\\Bericht Übung.pdf',
      ws,
      '20_Projects/Plan.md',
      'Bericht'
    );
    expect(outside.isWorkspaceRelative).toBe(false);
    expect(outside.label).toBe('Bericht');
    expect(outside.href).toBe('file:///C:/Temp/Bericht%20%C3%9Cbung.pdf');
    expect(extractLocalFileName(outside.href)).toBe('Bericht Übung.pdf');
  });

  it('allows file:// and local Windows paths in TipTap Link while blocking XSS schemes', () => {
    const deny = () => false;
    const allow = () => true;
    expect(isAllowedTipTapLinkUri('file:///G:/a/b.html', deny)).toBe(true);
    expect(isAllowedTipTapLinkUri(ISSUE_19_PATH, deny)).toBe(true);
    expect(isAllowedTipTapLinkUri('\\\\server\\share\\a.pdf', deny)).toBe(true);
    expect(isAllowedTipTapLinkUri('javascript:alert(1)', allow)).toBe(false);
    expect(isAllowedTipTapLinkUri('vbscript:msgbox(1)', allow)).toBe(false);
    expect(isAllowedTipTapLinkUri('data:text/html,<script>alert(1)</script>', allow)).toBe(false);
  });

  it('detects bare local paths in text including spaces, prose, multiple paths, and file:// URIs', () => {
    expect(findLocalPathsInText(ISSUE_19_PATH)).toEqual([
      { from: 0, to: ISSUE_19_PATH.length, raw: ISSUE_19_PATH },
    ]);

    const withProse = `See ${ISSUE_19_PATH} for the comparison, please.`;
    expect(findLocalPathsInText(withProse)).toEqual([
      { from: 4, to: 4 + ISSUE_19_PATH.length, raw: ISSUE_19_PATH },
    ]);

    const twoPaths = `Open ${ISSUE_19_PATH} and C:\\Temp\\notes_Übung.pdf now`;
    const foundTwo = findLocalPathsInText(twoPaths);
    expect(foundTwo.map((m) => m.raw)).toEqual([
      ISSUE_19_PATH,
      'C:\\Temp\\notes_Übung.pdf',
    ]);

    const withUriAndUnc =
      'Link file:///G:/Shared%20drives/a.html and \\\\fileserver\\Docs\\Plan 2026.docx.';
    const foundMixed = findLocalPathsInText(withUriAndUnc);
    expect(foundMixed.map((m) => m.raw)).toEqual([
      'file:///G:/Shared%20drives/a.html',
      '\\\\fileserver\\Docs\\Plan 2026.docx',
    ]);

    const folderPath = 'Folder G:\\Projects\\Docs.';
    expect(findLocalPathsInText(folderPath).map((m) => m.raw)).toEqual(['G:\\Projects\\Docs']);
  });
});
