import { GraphEdge, GraphNode, Person } from '../types/people';
import { FileNode } from '../types/workspace';
import { computeRelativeLink } from './path';

export const DEFAULT_PEOPLE_FOLDER = 'People';

const AVATAR_COLORS = [
  '#6366f1', // indigo
  '#8b5cf6', // violet
  '#3b82f6', // blue
  '#06b6d4', // cyan
  '#10b981', // emerald
  '#f59e0b', // amber
  '#ec4899', // pink
  '#14b8a6', // teal
  '#f97316', // orange
];

/**
 * Normalizes a workspace-relative People folder path (e.g. "/People/" -> "People").
 */
export function normalizePeopleFolder(raw?: string | null): string {
  const cleaned = (raw || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
  return cleaned || DEFAULT_PEOPLE_FOLDER;
}

/**
 * Normalizes an absolute workspace path into a consistent storage key across platforms.
 */
export function normalizeWorkspaceKey(workspacePath?: string | null): string {
  if (!workspacePath) return '';
  let norm = workspacePath.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  if (/^[A-Za-z]:/.test(norm)) {
    norm = norm.toLowerCase();
  }
  return norm;
}

/**
 * Resolves the effective People folder for a workspace, falling back to the global default.
 */
export function resolveWorkspacePeopleFolder(
  defaultFolder: string | undefined,
  overrides: Record<string, string> | undefined,
  workspacePath?: string | null
): { folder: string; isOverridden: boolean } {
  const key = normalizeWorkspaceKey(workspacePath);
  if (key && overrides) {
    const rawOverride = overrides[key] ?? (workspacePath ? overrides[workspacePath] : undefined);
    if (typeof rawOverride === 'string' && rawOverride.trim() !== '') {
      return {
        folder: normalizePeopleFolder(rawOverride),
        isOverridden: true,
      };
    }
  }
  return {
    folder: normalizePeopleFolder(defaultFolder),
    isOverridden: false,
  };
}

export interface WorkspaceFolderEntry {
  path: string;
  mdCount: number;
}

function isIndexableMarkdownName(name: string): boolean {
  const lower = name.toLowerCase();
  if (lower.endsWith('.excalidraw.md')) return false;
  return lower.endsWith('.md') || lower.endsWith('.markdown');
}

/**
 * Collects all folders in the workspace tree along with the recursive count of
 * indexable Markdown files inside each folder.
 */
export function collectWorkspaceFolders(root: FileNode | null): WorkspaceFolderEntry[] {
  if (!root) return [];
  const entries: WorkspaceFolderEntry[] = [];

  const walk = (node: FileNode): number => {
    if (!node.isDir) {
      return isIndexableMarkdownName(node.name) ? 1 : 0;
    }
    let count = 0;
    if (node.children) {
      for (const child of node.children) {
        count += walk(child);
      }
    }
    if (node.path) {
      entries.push({
        path: node.path.replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''),
        mdCount: count,
      });
    }
    return count;
  };

  walk(root);
  entries.sort((a, b) => a.path.localeCompare(b.path));
  return entries;
}

/**
 * Inspects whether a workspace-relative folder currently exists in the tree and counts its Markdown files.
 */
export function inspectPeopleFolderInTree(
  root: FileNode | null,
  folderPath: string
): { exists: boolean; mdCount: number } {
  const target = normalizePeopleFolder(folderPath).toLowerCase();
  const folders = collectWorkspaceFolders(root);
  const found = folders.find((f) => f.path.toLowerCase() === target);
  if (!found) {
    return { exists: false, mdCount: 0 };
  }
  return { exists: true, mdCount: found.mdCount };
}

/**
 * Converts a native absolute directory path into a workspace-relative POSIX path,
 * rejecting folders outside the active workspace or the workspace root itself.
 */
export function relativizeFolderToWorkspace(
  workspaceRoot: string,
  pickedAbsDir: string
): { ok: true; relPath: string } | { ok: false; error: string } {
  const normRoot = workspaceRoot.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  const normPicked = pickedAbsDir.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  if (!normRoot || !normPicked) {
    return { ok: false, error: 'Workspace or selected folder path is empty.' };
  }

  const isWin = /^[A-Za-z]:/.test(normRoot) || /^[A-Za-z]:/.test(normPicked);
  const cmpRoot = isWin ? normRoot.toLowerCase() : normRoot;
  const cmpPicked = isWin ? normPicked.toLowerCase() : normPicked;

  if (cmpPicked === cmpRoot) {
    return {
      ok: false,
      error: 'Please choose a subfolder inside the workspace rather than the workspace root itself.',
    };
  }
  if (!cmpPicked.startsWith(`${cmpRoot}/`)) {
    return {
      ok: false,
      error: 'The selected folder must be inside the currently open workspace.',
    };
  }

  const rel = normPicked.slice(normRoot.length + 1);
  return { ok: true, relPath: normalizePeopleFolder(rel) };
}

/**
 * Remaps the active People folder path if that folder (or one of its ancestor folders)
 * is renamed or moved inside File Explorer. Returns null when unaffected.
 */
export function remapPeopleFolderForMove(
  currentFolder: string,
  oldRelPath: string,
  newRelPath: string,
  isDir: boolean
): string | null {
  if (!isDir) return null;
  const cur = normalizePeopleFolder(currentFolder);
  const oldClean = oldRelPath.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const newClean = newRelPath.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!oldClean || !newClean) return null;

  const curLower = cur.toLowerCase();
  const oldLower = oldClean.toLowerCase();

  if (curLower === oldLower) {
    return normalizePeopleFolder(newClean);
  }
  if (curLower.startsWith(`${oldLower}/`)) {
    const suffix = cur.slice(oldClean.length);
    return normalizePeopleFolder(`${newClean}${suffix}`);
  }
  return null;
}

/**
 * Returns true if the resolved workspace-relative Markdown path lives inside peopleFolder.
 */
export function isPersonPath(resolvedPath: string, peopleFolder?: string): boolean {
  if (!resolvedPath) return false;
  const cleanPath = resolvedPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const lower = cleanPath.toLowerCase();
  if (!lower.endsWith('.md') && !lower.endsWith('.markdown')) {
    return false;
  }
  if (lower.endsWith('.excalidraw.md')) {
    return false;
  }
  const folder = normalizePeopleFolder(peopleFolder).toLowerCase();
  return lower.startsWith(`${folder}/`);
}

/**
 * Computes 1-2 character uppercase initials for a person's display name.
 */
export function getPersonInitials(name: string): string {
  const parts = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Deterministically maps a string (person name, org, or tag) to a dark-theme-friendly accent color.
 */
export function getDeterministicColor(key: string): string {
  const clean = (key || '').trim().toLowerCase();
  if (!clean) return '#64748b';
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

/**
 * Computes the standard relative Markdown link for inserting a person mention into currentFilePath.
 */
export function buildPersonLinkMarkdown(
  currentFilePath: string,
  person: Pick<Person, 'name' | 'path'>
): { label: string; href: string; markdown: string } {
  const isUntitled = !currentFilePath || currentFilePath.startsWith('untitled-');
  const fromPath = isUntitled ? 'untitled.md' : currentFilePath;
  const href = computeRelativeLink(fromPath, person.path);
  const label = person.name.startsWith('@') ? person.name : `@${person.name}`;
  return {
    label,
    href,
    markdown: `[${label}](${href})`,
  };
}

/**
 * Strips Markdown link destinations, task checkbox prefixes, and heading/list markers
 * to produce a clean readable preview snippet for mention and task rows.
 */
export function cleanMentionSnippet(lineText: string): string {
  let clean = (lineText || '').trim();
  // Remove leading task checkbox (`- [ ] `, `* [x] `, `1. [ ] `)
  clean = clean.replace(/^(?:[-*+]|\d+\.)\s+\[[ xX]\]\s+/, '');
  // Remove leading bullet or blockquote marker
  clean = clean.replace(/^(?:[-*+]|>)\s+/, '');
  // Replace Markdown links `[label](dest)` with just `label`
  clean = clean.replace(/\[([^\]]+)\]\((?:<[^>]+>|[^)]+)\)/g, '$1');
  // Strip inline formatting delimiters lightly
  clean = clean.replace(/(\*\*|__)(.*?)\1/g, '$2');
  return clean.trim();
}

export interface PositionedGraphNode extends GraphNode {
  x: number;
  y: number;
  radius: number;
}

/**
 * Deterministic Fruchterman-Reingold force-directed graph layout in pure TypeScript.
 * Produces stable, well-spaced coordinates within [pad, width-pad] x [pad, height-pad].
 */
export function computeForceGraphLayout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  width: number,
  height: number,
  iterations = 140
): PositionedGraphNode[] {
  if (nodes.length === 0) return [];

  const cx = width / 2;
  const cy = height / 2;
  const pad = 54;
  const usableW = Math.max(120, width - pad * 2);
  const usableH = Math.max(120, height - pad * 2);

  // Initial deterministic circular placement sorted by ID
  const sorted = [...nodes].sort((a, b) => a.id.localeCompare(b.id));
  const initRadius = Math.min(usableW, usableH) * 0.34;

  const positioned: PositionedGraphNode[] = sorted.map((node, i) => {
    const angle = (2 * Math.PI * i) / Math.max(1, sorted.length) - Math.PI / 2;
    const r = Math.min(28, Math.max(14, 14 + Math.sqrt(Math.max(0, node.mentionCount)) * 3.2));
    return {
      ...node,
      x: sorted.length === 1 ? cx : cx + Math.cos(angle) * initRadius,
      y: sorted.length === 1 ? cy : cy + Math.sin(angle) * initRadius,
      radius: r,
    };
  });

  if (positioned.length === 1) {
    return positioned;
  }

  const indexById = new Map<string, number>();
  positioned.forEach((n, idx) => indexById.set(n.id, idx));

  const validEdges: Array<{ u: number; v: number; weight: number }> = [];
  for (const e of edges) {
    const u = indexById.get(e.source);
    const v = indexById.get(e.target);
    if (u !== undefined && v !== undefined && u !== v) {
      validEdges.push({ u, v, weight: Math.max(1, e.weight) });
    }
  }

  const area = usableW * usableH;
  const k = Math.max(60, Math.sqrt(area / positioned.length) * 0.85);
  const dx = new Float64Array(positioned.length);
  const dy = new Float64Array(positioned.length);

  for (let iter = 0; iter < iterations; iter++) {
    dx.fill(0);
    dy.fill(0);

    // Pairwise repulsion
    for (let i = 0; i < positioned.length; i++) {
      for (let j = i + 1; j < positioned.length; j++) {
        let vx = positioned[i].x - positioned[j].x;
        let vy = positioned[i].y - positioned[j].y;
        let dist = Math.hypot(vx, vy);
        if (dist < 0.01) {
          vx = 0.5 + (i % 3) * 0.2;
          vy = 0.5 + (j % 3) * 0.2;
          dist = Math.hypot(vx, vy);
        }
        const minDist = positioned[i].radius + positioned[j].radius + 26;
        const repulse = (k * k) / dist + (dist < minDist ? (minDist - dist) * 6 : 0);
        const fx = (vx / dist) * repulse;
        const fy = (vy / dist) * repulse;
        dx[i] += fx;
        dy[i] += fy;
        dx[j] -= fx;
        dy[j] -= fy;
      }
    }

    // Spring attraction along edges
    for (const edge of validEdges) {
      const a = positioned[edge.u];
      const b = positioned[edge.v];
      const vx = a.x - b.x;
      const vy = a.y - b.y;
      const dist = Math.max(0.01, Math.hypot(vx, vy));
      const strength = 1 + Math.min(2.5, Math.log2(edge.weight + 1) * 0.6);
      const attract = ((dist * dist) / k) * 0.55 * strength;
      const fx = (vx / dist) * attract;
      const fy = (vy / dist) * attract;
      dx[edge.u] -= fx;
      dy[edge.u] -= fy;
      dx[edge.v] += fx;
      dy[edge.v] += fy;
    }

    // Gentle gravity toward center so disconnected components stay in frame
    const gravity = 0.06;
    for (let i = 0; i < positioned.length; i++) {
      dx[i] += (cx - positioned[i].x) * gravity;
      dy[i] += (cy - positioned[i].y) * gravity;
    }

    const temp = Math.max(2, (1 - iter / iterations) * (Math.min(usableW, usableH) * 0.12));
    for (let i = 0; i < positioned.length; i++) {
      const disp = Math.hypot(dx[i], dy[i]);
      if (disp > 0.001) {
        const step = Math.min(disp, temp);
        positioned[i].x += (dx[i] / disp) * step;
        positioned[i].y += (dy[i] / disp) * step;
      }
      positioned[i].x = Math.max(pad, Math.min(width - pad, positioned[i].x));
      positioned[i].y = Math.max(pad, Math.min(height - pad, positioned[i].y));
    }
  }

  return positioned;
}
