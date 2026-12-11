import { FileNode } from '../types/workspace';
import { resolveRelativePath } from './path';

export type EditorFileKind = 'markdown' | 'mermaid' | 'excalidraw' | 'text';

export function isObsidianExcalidrawFile(filePath: string): boolean {
  return filePath.toLowerCase().endsWith('.excalidraw.md');
}

export function isExcalidrawFile(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  return lower.endsWith('.excalidraw') || lower.endsWith('.excalidraw.md');
}

export function isMermaidFile(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  return lower.endsWith('.mmd') || lower.endsWith('.mermaid');
}

export function isDiagramFile(filePath: string): boolean {
  return isMermaidFile(filePath) || isExcalidrawFile(filePath);
}

export function getFileKind(filePath: string): EditorFileKind {
  if (isExcalidrawFile(filePath)) return 'excalidraw';
  if (isMermaidFile(filePath)) return 'mermaid';
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'markdown';
  return 'text';
}

export function getDiagramDisplayName(filePath: string): string {
  const base = filePath.split(/[/\\]/).pop() || filePath || 'diagram';
  return (
    base
      .replace(/\.excalidraw\.md$/i, '')
      .replace(/\.(excalidraw|mmd|mermaid|md|markdown)$/i, '') || base
  );
}

export const STARTER_MERMAID_TEMPLATE = `flowchart TD
    A[Start] --> B{Decision}
    B -->|Yes| C[Build Something Great]
    B -->|No| D[Iterate & Refine]
    D --> B
`;

export function createStarterExcalidrawJson(): string {
  return JSON.stringify(
    {
      type: 'excalidraw',
      version: 2,
      source: 'https://github.com/sasch/agy-md-editor',
      elements: [],
      appState: {
        gridSize: 20,
        viewBackgroundColor: '#ffffff',
      },
      files: {},
    },
    null,
    2
  ) + '\n';
}

export function createStarterObsidianExcalidrawMd(): string {
  const json = createStarterExcalidrawJson().trim();
  return `---

excalidraw-plugin: parsed
tags: [excalidraw]

---
==⚠  Switch to EXCALIDRAW VIEW in the MORE OPTIONS menu of this document. ⚠==

# Excalidraw Data
## Text Elements
%%
## Drawing
\`\`\`json
${json}
\`\`\`
%%
`;
}

function collectAllFiles(node: FileNode | null, out: string[] = []): string[] {
  if (!node) return out;
  if (!node.isDir && node.path) {
    out.push(node.path);
  }
  if (node.children) {
    for (const child of node.children) {
      collectAllFiles(child, out);
    }
  }
  return out;
}

/**
 * Resolves a Markdown link or Obsidian wikilink target (which may include `|width`
 * aliases, `#heading` anchors, URL encoding, or bare filenames) to a workspace-relative path.
 */
export function resolveDiagramEmbedTarget(
  tree: FileNode | null,
  currentFilePath: string,
  rawTarget: string
): string | null {
  const cleaned = rawTarget
    .trim()
    .split('|')[0]
    .split('#')[0]
    .trim();
  if (!cleaned) return null;

  let decoded = cleaned;
  try {
    decoded = decodeURIComponent(cleaned);
  } catch {
    // Keep raw string if URI decoding fails
  }

  const normalized = decoded.replace(/\\/g, '/').replace(/^\/+/, '');
  const allFiles = collectAllFiles(tree);
  const byLower = new Map<string, string>();
  for (const p of allFiles) {
    byLower.set(p.toLowerCase(), p);
  }

  // 1. Try resolving relative to current file (pass raw `cleaned` so resolveRelativePath decodes once)
  const relCandidate = resolveRelativePath(currentFilePath, cleaned).replace(/^\/+/, '');
  const relHit = byLower.get(relCandidate.toLowerCase());
  if (relHit) return relHit;

  // 2. Try exact workspace-relative path
  const directHit = byLower.get(normalized.toLowerCase());
  if (directHit) return directHit;

  // 3. Try adding known diagram extensions when omitted (Obsidian style `![[sketch]]` or `![[sketch.excalidraw]]`)
  const extraExts = ['.md', '.excalidraw', '.excalidraw.md', '.mmd', '.mermaid'];
  for (const ext of extraExts) {
    const relWithExt = byLower.get(`${relCandidate}${ext}`.toLowerCase());
    if (relWithExt) return relWithExt;
    const directWithExt = byLower.get(`${normalized}${ext}`.toLowerCase());
    if (directWithExt) return directWithExt;
  }

  // 4. Fallback: search workspace tree by basename (Obsidian shortest-path wikilink convention)
  const targetLower = normalized.toLowerCase();
  const baseCandidates = [targetLower, ...extraExts.map((ext) => `${targetLower}${ext}`)];
  for (const p of allFiles) {
    const pLower = p.toLowerCase();
    const baseName = pLower.split('/').pop() || pLower;
    if (baseCandidates.includes(baseName) || baseCandidates.some((c) => pLower.endsWith(`/${c}`))) {
      return p;
    }
  }

  // Even if tree is unavailable or not yet loaded, return relative path when it explicitly looks like a diagram file
  if (isDiagramFile(relCandidate)) {
    return relCandidate;
  }
  return null;
}
