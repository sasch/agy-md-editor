import LZString from 'lz-string';
import { exportToSvg, exportToBlob } from '@excalidraw/excalidraw';
import type { BinaryFiles, AppState } from '@excalidraw/excalidraw/types';
import { isObsidianExcalidrawFile } from './diagramFiles';

// Keep element typing flexible across Excalidraw versions while staying type-safe
export type ExcalidrawSceneElement = Record<string, any>;

export type ExcalidrawStorageFormat = 'json' | 'obsidian-json' | 'obsidian-compressed';

export interface ParsedExcalidrawDocument {
  format: ExcalidrawStorageFormat;
  elements: ExcalidrawSceneElement[];
  appState: Partial<AppState> & Record<string, any>;
  files: BinaryFiles;
  /** Original raw content, preserved for Obsidian `.excalidraw.md` round-tripping */
  rawSource: string;
  /** True when the source file was empty and seeded with an empty scene */
  wasEmpty: boolean;
}

const DRAWING_BLOCK_REGEX = /```(compressed-json|json)[ \t]*\r?\n([\s\S]*?)```/;

function chunkString(str: string, chunkSize = 256): string {
  if (str.length <= chunkSize) return str;
  const parts: string[] = [];
  for (let i = 0; i < str.length; i += chunkSize) {
    parts.push(str.slice(i, i + chunkSize));
  }
  return parts.join('\n');
}

function defaultEmptyScene(): {
  elements: ExcalidrawSceneElement[];
  appState: Record<string, any>;
  files: BinaryFiles;
} {
  return {
    elements: [],
    appState: {
      gridSize: 20,
      viewBackgroundColor: '#ffffff',
    },
    files: {},
  };
}

/**
 * Parses either a standard `.excalidraw` JSON file or an Obsidian `.excalidraw.md`
 * file (supporting both `json` and LZ-String `compressed-json` drawing blocks).
 */
export function parseExcalidrawContent(
  raw: string,
  filePath: string
): ParsedExcalidrawDocument {
  const isObsidian = isObsidianExcalidrawFile(filePath);
  const trimmed = raw.trim();

  if (!trimmed) {
    const empty = defaultEmptyScene();
    return {
      format: isObsidian ? 'obsidian-json' : 'json',
      elements: empty.elements,
      appState: empty.appState,
      files: empty.files,
      rawSource: raw,
      wasEmpty: true,
    };
  }

  if (isObsidian) {
    const match = raw.match(DRAWING_BLOCK_REGEX);
    if (!match) {
      // Fallback: maybe user stored plain JSON inside a .excalidraw.md file
      if (trimmed.startsWith('{')) {
        const parsed = JSON.parse(trimmed);
        return {
          format: 'obsidian-json',
          elements: Array.isArray(parsed.elements) ? parsed.elements : [],
          appState: parsed.appState && typeof parsed.appState === 'object' ? parsed.appState : {},
          files: parsed.files && typeof parsed.files === 'object' ? parsed.files : {},
          rawSource: raw,
          wasEmpty: false,
        };
      }
      throw new Error(
        'Could not find a ```json or ```compressed-json drawing block in this .excalidraw.md file.'
      );
    }

    const blockKind = match[1];
    const payload = match[2].trim();
    let jsonText = payload;

    if (blockKind === 'compressed-json') {
      const compactBase64 = payload.replace(/[\r\n\s]+/g, '');
      const decompressed = LZString.decompressFromBase64(compactBase64);
      if (!decompressed) {
        throw new Error('Failed to decompress Obsidian Excalidraw compressed-json payload.');
      }
      jsonText = decompressed;
    }

    const parsed = JSON.parse(jsonText);
    return {
      format: blockKind === 'compressed-json' ? 'obsidian-compressed' : 'obsidian-json',
      elements: Array.isArray(parsed.elements) ? parsed.elements : [],
      appState: parsed.appState && typeof parsed.appState === 'object' ? parsed.appState : {},
      files: parsed.files && typeof parsed.files === 'object' ? parsed.files : {},
      rawSource: raw,
      wasEmpty: false,
    };
  }

  const parsed = JSON.parse(trimmed);
  return {
    format: 'json',
    elements: Array.isArray(parsed.elements) ? parsed.elements : [],
    appState: parsed.appState && typeof parsed.appState === 'object' ? parsed.appState : {},
    files: parsed.files && typeof parsed.files === 'object' ? parsed.files : {},
    rawSource: raw,
    wasEmpty: false,
  };
}

/**
 * Extracts only the persistent subset of Excalidraw appState so viewport/ephemeral
 * fields never pollute saved files or cause spurious Git diffs.
 */
function pickPersistentAppState(appState: Partial<AppState> & Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  const keys = [
    'gridSize',
    'gridStep',
    'gridModeEnabled',
    'viewBackgroundColor',
    'theme',
    'lockedMultiSelections',
  ];
  for (const key of keys) {
    if (appState[key] !== undefined) {
      out[key] = appState[key];
    }
  }
  if (out.viewBackgroundColor === undefined) {
    out.viewBackgroundColor = '#ffffff';
  }
  return out;
}

/**
 * Formats `# Text Elements` lines matching Obsidian Excalidraw plugin's convention:
 * `<text> ^<elementId>` separated by blank lines.
 */
function buildObsidianTextElementsSection(elements: readonly ExcalidrawSceneElement[]): string {
  const blocks: string[] = [];
  for (const el of elements) {
    if (!el || el.isDeleted || el.type !== 'text') continue;
    const rawText = typeof el.originalText === 'string' ? el.originalText : typeof el.text === 'string' ? el.text : '';
    const cleaned = rawText.replace(/\r\n/g, '\n').trim();
    if (!cleaned) continue;
    const id = typeof el.id === 'string' && el.id ? el.id : '';
    blocks.push(id ? `${cleaned} ^${id}` : cleaned);
  }
  return blocks.join('\n\n');
}

/**
 * Updates the `# Text Elements` / `## Text Elements` section in an Obsidian
 * `.excalidraw.md` document while preserving frontmatter and all other sections.
 */
function replaceObsidianTextElementsSection(source: string, newTextBody: string): string {
  const sectionRegex = /(^#{1,2}[ \t]+Text Elements[ \t]*\r?\n)([\s\S]*?)(\r?\n%%|\r?\n#{1,2}[ \t]+)/m;
  if (!sectionRegex.test(source)) {
    return source;
  }
  const formattedBody = newTextBody ? `${newTextBody}\n` : '';
  return source.replace(sectionRegex, (_match, header: string, _oldBody: string, trailer: string) => {
    return `${header}${formattedBody}${trailer}`;
  });
}

/**
 * Serializes an Excalidraw scene back to `.excalidraw` JSON or Obsidian `.excalidraw.md`,
 * preserving frontmatter, surrounding sections, Text Elements, and original compression format.
 */
export function serializeExcalidrawDocument(
  doc: ParsedExcalidrawDocument,
  elements: readonly ExcalidrawSceneElement[],
  appState: Partial<AppState> & Record<string, any>,
  files: BinaryFiles
): string {
  const nonDeletedElements = elements.filter((el) => el && !el.isDeleted);
  const payloadObject = {
    type: 'excalidraw',
    version: 2,
    source: 'https://github.com/sasch/agy-md-editor',
    elements: nonDeletedElements,
    appState: pickPersistentAppState(appState),
    files: files || {},
  };

  if (doc.format === 'json') {
    return `${JSON.stringify(payloadObject, null, 2)}\n`;
  }

  const isCompressed = doc.format === 'obsidian-compressed';
  const blockLang = isCompressed ? 'compressed-json' : 'json';
  const serializedPayload = isCompressed
    ? chunkString(LZString.compressToBase64(JSON.stringify(payloadObject)), 256)
    : JSON.stringify(payloadObject, null, 2);

  const textSectionBody = buildObsidianTextElementsSection(nonDeletedElements);

  // If the file originally had an Obsidian `.excalidraw.md` template, preserve it verbatim
  if (doc.rawSource && DRAWING_BLOCK_REGEX.test(doc.rawSource)) {
    let updated = replaceObsidianTextElementsSection(doc.rawSource, textSectionBody);
    updated = updated.replace(
      DRAWING_BLOCK_REGEX,
      () => `\`\`\`${blockLang}\n${serializedPayload}\n\`\`\``
    );
    return updated;
  }

  // Otherwise construct a standard Obsidian Excalidraw document
  const textBlock = textSectionBody ? `${textSectionBody}\n` : '';
  return `---

excalidraw-plugin: parsed
tags: [excalidraw]

---
==⚠  Switch to EXCALIDRAW VIEW in the MORE OPTIONS menu of this document. ⚠==

# Excalidraw Data
## Text Elements
${textBlock}%%
## Drawing
\`\`\`${blockLang}
${serializedPayload}
\`\`\`
%%
`;
}

/**
 * Computes a deterministic fingerprint of persisted scene data only, ignoring
 * viewport scroll/zoom/selection changes so opening or panning never marks a tab dirty.
 */
export function computeExcalidrawSceneSignature(
  elements: readonly ExcalidrawSceneElement[],
  appState: Partial<AppState> & Record<string, any>,
  files: BinaryFiles
): string {
  const activeEls = elements
    .filter((el) => el && !el.isDeleted)
    .map((el) => `${el.id}:${el.version ?? 0}:${el.versionNonce ?? 0}:${el.updated ?? 0}`);
  const fileKeys = Object.keys(files || {}).sort();
  const bg = appState?.viewBackgroundColor ?? '#ffffff';
  const grid = appState?.gridSize ?? null;
  const theme = appState?.theme ?? '';
  return `${activeEls.join('|')}#${fileKeys.join(',')}#${bg}#${grid}#${theme}`;
}

/**
 * Renders any `.excalidraw` or `.excalidraw.md` file content to an SVG markup string
 * (used by inline Markdown embeds and Print Preview).
 */
export async function renderExcalidrawContentToSvg(
  rawContent: string,
  filePath: string,
  theme: 'dark' | 'light' = 'dark'
): Promise<string> {
  const parsed = parseExcalidrawContent(rawContent, filePath);
  const activeElements = parsed.elements.filter((el) => el && !el.isDeleted);
  if (activeElements.length === 0) {
    return '';
  }

  const svgEl = await exportToSvg({
    elements: activeElements as any,
    appState: {
      ...parsed.appState,
      exportWithDarkMode: theme === 'dark',
      exportBackground: true,
    },
    files: parsed.files || null,
    exportPadding: 16,
  });

  svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return new XMLSerializer().serializeToString(svgEl);
}

/**
 * Exports an in-memory Excalidraw scene directly to SVG markup string.
 */
export async function exportSceneToSvgString(
  elements: readonly ExcalidrawSceneElement[],
  appState: Partial<AppState> & Record<string, any>,
  files: BinaryFiles,
  theme: 'dark' | 'light'
): Promise<string> {
  const activeElements = elements.filter((el) => el && !el.isDeleted);
  const svgEl = await exportToSvg({
    elements: activeElements as any,
    appState: {
      ...appState,
      exportWithDarkMode: theme === 'dark',
      exportBackground: true,
    },
    files: files || null,
    exportPadding: 20,
  });
  svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return new XMLSerializer().serializeToString(svgEl);
}

/**
 * Exports an in-memory Excalidraw scene directly to a base64-encoded PNG string.
 */
export async function exportSceneToPngBase64(
  elements: readonly ExcalidrawSceneElement[],
  appState: Partial<AppState> & Record<string, any>,
  files: BinaryFiles,
  theme: 'dark' | 'light'
): Promise<string> {
  const activeElements = elements.filter((el) => el && !el.isDeleted);
  const blob = await exportToBlob({
    elements: activeElements as any,
    appState: {
      ...appState,
      exportWithDarkMode: theme === 'dark',
      exportBackground: true,
    },
    files: files || null,
    mimeType: 'image/png',
    exportPadding: 20,
  });

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.replace(/^data:image\/png;base64,/, ''));
    };
    reader.onerror = () => reject(new Error('Failed to encode PNG blob'));
    reader.readAsDataURL(blob);
  });
}
