import { computeRelativeLink, encodeMarkdownPath } from './path';

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function stripSurroundingQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if (
      (first === '"' && last === '"') ||
      (first === "'" && last === "'") ||
      (first === '<' && last === '>')
    ) {
      return trimmed.slice(1, -1).trim();
    }
  }
  return trimmed;
}

export function isWebUrl(href: string): boolean {
  return /^(https?:\/\/|mailto:|www\.)/i.test(href.trim());
}

export function isWindowsDrivePath(value: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(value);
}

export function isUncPath(value: string): boolean {
  return /^\\\\[^\\/:*?"<>|\s]+\\[^\\/:*?"<>|\s]+/.test(value);
}

export function isFileUri(value: string): boolean {
  return /^file:\/\//i.test(value);
}

export function isPosixAbsolutePath(value: string): boolean {
  return /^\/(?:[^/\0\r\n]+\/)+[^/\0\r\n]+$/.test(value);
}

export function isAbsoluteLocalTarget(value: string): boolean {
  const cleaned = stripSurroundingQuotes(value);
  if (!cleaned || /[\0\r\n]/.test(cleaned)) return false;
  return (
    isFileUri(cleaned) ||
    isWindowsDrivePath(cleaned) ||
    isUncPath(cleaned) ||
    isPosixAbsolutePath(cleaned)
  );
}

export function localPathToFileUri(rawPath: string): string {
  const cleaned = stripSurroundingQuotes(rawPath);
  if (isFileUri(cleaned)) {
    return cleaned.replace(/ /g, '%20');
  }
  if (isWindowsDrivePath(cleaned)) {
    const forward = cleaned.replace(/\\/g, '/');
    const drive = forward.slice(0, 2);
    const rest = forward.slice(2).replace(/^\/+/, '');
    const encodedRest = encodeMarkdownPath(rest);
    return `file:///${drive}/${encodedRest}`;
  }
  if (isUncPath(cleaned)) {
    const withoutPrefix = cleaned.slice(2).replace(/\\/g, '/');
    const firstSlash = withoutPrefix.indexOf('/');
    if (firstSlash === -1) {
      return `file://${withoutPrefix}/`;
    }
    const host = withoutPrefix.slice(0, firstSlash);
    const rest = withoutPrefix.slice(firstSlash + 1).replace(/^\/+/, '');
    return `file://${host}/${encodeMarkdownPath(rest)}`;
  }
  if (isPosixAbsolutePath(cleaned)) {
    return `file://${encodeMarkdownPath(cleaned)}`;
  }
  return cleaned;
}

export function fileUriToDisplayPath(href: string): string {
  const cleaned = stripSurroundingQuotes(href);
  if (!isFileUri(cleaned)) {
    return cleaned;
  }

  // Strip fragment/query and scheme prefix
  const withoutScheme = cleaned.replace(/^file:\/\//i, '').split(/[?#]/)[0];
  const slashIdx = withoutScheme.indexOf('/');
  const host = slashIdx === -1 ? withoutScheme : withoutScheme.slice(0, slashIdx);
  const rawPath = slashIdx === -1 ? '/' : withoutScheme.slice(slashIdx);
  const decodedPath = safeDecode(rawPath);

  if (host && host.toLowerCase() !== 'localhost') {
    const winRest = decodedPath.replace(/\//g, '\\');
    return `\\\\${host}${winRest}`;
  }

  if (/^\/[A-Za-z]:(?:\/|$)/.test(decodedPath)) {
    return decodedPath.slice(1).replace(/\//g, '\\');
  }

  return decodedPath;
}

function normalizeForCompare(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '');
}

export function tryRelativizeLocalPathToWorkspace(
  rawPath: string,
  workspacePath?: string
): string | null {
  if (!workspacePath) return null;
  const display = fileUriToDisplayPath(rawPath);
  const normTarget = normalizeForCompare(display);
  const normWs = normalizeForCompare(workspacePath);
  if (!normTarget || !normWs) return null;

  const isWinTarget = /^[A-Za-z]:(?:\/|$)/.test(normTarget) || normTarget.startsWith('//');
  const isWinWs = /^[A-Za-z]:(?:\/|$)/.test(normWs) || normWs.startsWith('//');
  const compareTarget = isWinTarget || isWinWs ? normTarget.toLowerCase() : normTarget;
  const compareWs = isWinTarget || isWinWs ? normWs.toLowerCase() : normWs;

  if (!compareTarget.startsWith(compareWs)) return null;
  // Require strict path boundary so sibling-prefix folders (e.g. /vault vs /vault-extra) never match
  if (normTarget.slice(normWs.length, normWs.length + 1) !== '/') return null;

  return normTarget.slice(normWs.length + 1);
}

export function extractLocalFileName(rawPath: string): string {
  const display = fileUriToDisplayPath(rawPath).replace(/[\\/]+$/, '');
  const parts = display.split(/[\\/]/).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : display;
}

export interface LocalLinkInsertion {
  label: string;
  href: string;
  isWorkspaceRelative: boolean;
  displayPath: string;
}

export function buildLocalLinkInsertion(
  rawInput: string,
  workspacePath: string | undefined,
  currentFilePath: string,
  labelOverride?: string
): LocalLinkInsertion {
  const cleaned = stripSurroundingQuotes(rawInput);
  const relInWorkspace = tryRelativizeLocalPathToWorkspace(cleaned, workspacePath);

  if (relInWorkspace) {
    const fromPath =
      currentFilePath && !currentFilePath.startsWith('untitled-')
        ? currentFilePath
        : 'untitled.md';
    const href = computeRelativeLink(fromPath, relInWorkspace);
    const defaultLabel = extractLocalFileName(relInWorkspace) || relInWorkspace;
    return {
      label: labelOverride?.trim() || defaultLabel,
      href,
      isWorkspaceRelative: true,
      displayPath: relInWorkspace,
    };
  }

  const displayPath = fileUriToDisplayPath(cleaned);
  const defaultLabel = extractLocalFileName(cleaned) || displayPath;
  return {
    label: labelOverride?.trim() || defaultLabel,
    href: localPathToFileUri(cleaned),
    isWorkspaceRelative: false,
    displayPath,
  };
}

export function isAllowedTipTapLinkUri(
  uri: string,
  defaultValidate: (u: string) => boolean
): boolean {
  const compact = uri.replace(/\s+/g, '');
  if (/^(vbscript|javascript):/i.test(compact)) {
    return false;
  }
  if (/^data:/i.test(compact) && !/^data:image\/(gif|png|jpeg|webp);/i.test(compact)) {
    return false;
  }
  if (isFileUri(uri) || isWindowsDrivePath(uri) || isUncPath(uri)) {
    return true;
  }
  return defaultValidate(uri);
}

export interface LocalPathMatch {
  from: number;
  to: number;
  raw: string;
}

const FILE_URI_MATCH_RE = /file:\/\/[^\s)\]<>"']+/gi;
const LOCAL_ROOT_RE = /(?:^|[\s(<"'])(?:[A-Za-z]:\\|\\\\[^\\/:*?"<>|\s]+\\[^\\/:*?"<>|\s]+\\)/g;
const KNOWN_FILE_EXT_RE =
  /\.(?:excalidraw\.md|markdown|md|html|htm|pdf|xlsx|xls|xlsm|csv|docx|doc|pptx|ppt|txt|json|yaml|yml|toml|xml|svg|png|jpe?g|gif|webp|bmp|ico|mmd|mermaid|excalidraw|zip|tar|gz|7z|rar|mp3|mp4|wav|mov|avi|webm|log|ini|cfg|conf|env|sh|bat|ps1|py|js|jsx|ts|tsx|css|scss|sql|go|rs|java|c|cpp|h|hpp|ics|eml|msg|rtf|odt|ods|odp|one|drawio)(?=$|[\s.,;:!?)\]>"'])/gi;
const NESTED_ROOT_RE = /(?:file:\/\/|[A-Za-z]:\\|\\\\[^\\/:*?"<>|\s]+\\)/i;

function trimTrailingPunctuation(raw: string): string {
  let end = raw.length;
  while (end > 0) {
    const ch = raw[end - 1];
    if (ch === '.' || ch === ',' || ch === ';' || ch === ':' || ch === '!' || ch === '?') {
      end--;
      continue;
    }
    if (ch === ')' && !raw.slice(0, end - 1).includes('(')) {
      end--;
      continue;
    }
    break;
  }
  return raw.slice(0, end);
}

function overlapsExisting(matches: LocalPathMatch[], from: number, to: number): boolean {
  return matches.some((m) => from < m.to && to > m.from);
}

/**
 * Finds bare `file://` URIs, Windows drive paths (including spaces), and UNC paths in plain text
 * without spanning across a second path on the same line or swallowing trailing prose after a file extension.
 */
export function findLocalPathsInText(text: string): LocalPathMatch[] {
  if (!text) return [];
  const matches: LocalPathMatch[] = [];

  // 1. file:// URIs first
  FILE_URI_MATCH_RE.lastIndex = 0;
  let uriMatch: RegExpExecArray | null;
  while ((uriMatch = FILE_URI_MATCH_RE.exec(text)) !== null) {
    const raw = trimTrailingPunctuation(uriMatch[0]);
    if (raw.length > 'file://'.length) {
      matches.push({ from: uriMatch.index, to: uriMatch.index + raw.length, raw });
    }
  }

  // 2. Bare Windows drive and UNC roots
  const roots: Array<{ start: number; prefixEnd: number }> = [];
  LOCAL_ROOT_RE.lastIndex = 0;
  let rootMatch: RegExpExecArray | null;
  while ((rootMatch = LOCAL_ROOT_RE.exec(text)) !== null) {
    const full = rootMatch[0];
    const leadChar = full[0];
    const hasLeadDelim = /[\s(<"']/.test(leadChar);
    const start = hasLeadDelim ? rootMatch.index + 1 : rootMatch.index;
    const prefixEnd = rootMatch.index + full.length;
    if (!overlapsExisting(matches, start, prefixEnd)) {
      roots.push({ start, prefixEnd });
    }
  }

  for (let i = 0; i < roots.length; i++) {
    const { start, prefixEnd } = roots[i];
    if (overlapsExisting(matches, start, start + 1)) continue;

    // Limit scan window before the next local path root or file:// URI
    let limit = text.length;
    if (i + 1 < roots.length && roots[i + 1].start < limit) {
      limit = roots[i + 1].start;
    }
    for (const existing of matches) {
      if (existing.from > start && existing.from < limit) {
        limit = existing.from;
      }
    }

    const slice = text.slice(start, limit);
    // Do not cross quotes, angle brackets, pipes, or backticks
    const hardStopIdx = slice.search(/[\r\n<>"'|`]/);
    const bounded = hardStopIdx === -1 ? slice : slice.slice(0, hardStopIdx);

    // Ensure no nested path root slips in
    const afterRoot = bounded.slice(prefixEnd - start);
    const nested = NESTED_ROOT_RE.exec(afterRoot);
    const safeSegment =
      nested && nested.index > 0 ? bounded.slice(0, prefixEnd - start + nested.index) : bounded;

    // Prefer ending cleanly at a recognized file extension (handles spaces in folder/file names)
    let chosenEnd = -1;
    KNOWN_FILE_EXT_RE.lastIndex = 0;
    let extMatch: RegExpExecArray | null;
    while ((extMatch = KNOWN_FILE_EXT_RE.exec(safeSegment)) !== null) {
      const candidateEnd = extMatch.index + extMatch[0].length;
      const beforeExt = safeSegment.slice(0, candidateEnd);
      // Require at least one backslash after root prefix before trusting an extension match
      if (beforeExt.includes('\\') && candidateEnd > prefixEnd - start) {
        chosenEnd = candidateEnd;
        break;
      }
    }

    let raw: string;
    if (chosenEnd !== -1) {
      raw = safeSegment.slice(0, chosenEnd);
    } else {
      // Fallback for folder paths or unknown extensions: match contiguous non-whitespace path
      const nonWsMatch = /^[^\s]+/.exec(safeSegment);
      raw = nonWsMatch ? trimTrailingPunctuation(nonWsMatch[0]) : '';
    }

    if (raw.length >= 4 && !overlapsExisting(matches, start, start + raw.length)) {
      matches.push({ from: start, to: start + raw.length, raw });
    }
  }

  return matches.sort((a, b) => a.from - b.from);
}
