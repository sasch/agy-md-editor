import { FileNode } from '../types/workspace';

export interface RevealCapabilities {
  canRevealInExplorer: boolean;
  canRevealInFileManager: boolean;
}

export function isUntitledPath(path?: string | null): boolean {
  return !path || path.startsWith('untitled-');
}

export function getAncestorFolderPaths(filePath: string): string[] {
  const normalized = filePath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!normalized) return [];
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length <= 1) return [];
  const ancestors: string[] = [];
  for (let i = 0; i < parts.length - 1; i++) {
    ancestors.push(parts.slice(0, i + 1).join('/'));
  }
  return ancestors;
}

export function isPathInTree(root: FileNode | null, targetPath?: string | null): boolean {
  if (!root || !targetPath) return false;
  const normalizedTarget = targetPath.replace(/\\/g, '/');
  const walk = (nodes: FileNode[] | undefined): boolean => {
    if (!nodes) return false;
    for (const node of nodes) {
      if (node.path === normalizedTarget) return true;
      if (node.isDir && walk(node.children)) return true;
    }
    return false;
  };
  return walk(root.children);
}

export function getRevealCapabilities(
  root: FileNode | null,
  targetPath?: string | null,
  tabId?: string | null
): RevealCapabilities {
  if (!targetPath || isUntitledPath(tabId ?? targetPath)) {
    return {
      canRevealInExplorer: false,
      canRevealInFileManager: false,
    };
  }
  return {
    canRevealInExplorer: isPathInTree(root, targetPath),
    canRevealInFileManager: true,
  };
}
