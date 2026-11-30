import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { FileNode } from '../../types/workspace';
import {
  Folder,
  FolderOpen,
  FileText,
  FileCode,
  Image,
  ChevronRight,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Plus,
  FolderPlus,
  RefreshCw,
  Trash2,
  FileEdit,
  Copy,
  File,
  ExternalLink,
} from 'lucide-react';
import { ContextMenu, ContextMenuItem } from '../Common/ContextMenu';

interface FileTreeProps {
  root: FileNode | null;
  workspaceRoot?: string;
  activeFilePath?: string;
  onOpenFile: (path: string) => void;
  onCreateFile: (parentPath: string, isDir: boolean) => void;
  onRenameFile: (oldPath: string) => void;
  onDeleteFile: (path: string) => void;
  onRefresh: () => void;
  onCopyFileName: (path: string) => void;
  onCopyRelativePath: (path: string) => void;
  onCopyFullPath: (path: string) => void;
  onOpenExternal?: (path: string) => void;
}

const getFileIcon = (name: string) => {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'md' || ext === 'markdown') return <FileText className="w-3.5 h-3.5 text-blue-400 shrink-0" />;
  if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(ext || ''))
    return <Image className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
  return <FileCode className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
};

interface TreeNodeProps {
  node: FileNode;
  level: number;
  activeFilePath?: string;
  collapsedPaths: Set<string>;
  onToggleFolder: (path: string) => void;
  onOpenFile: (path: string) => void;
  onCreateFile: (parentPath: string, isDir: boolean) => void;
  onRenameFile: (oldPath: string) => void;
  onDeleteFile: (path: string) => void;
  onNodeContextMenu: (e: React.MouseEvent, node: FileNode) => void;
  onCopyFullPath: (path: string) => void;
}

const TreeNode: React.FC<TreeNodeProps> = ({
  node,
  level,
  activeFilePath,
  collapsedPaths,
  onToggleFolder,
  onOpenFile,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
  onNodeContextMenu,
  onCopyFullPath,
}) => {
  const isOpen = !collapsedPaths.has(node.path); // By default, all folders are expanded
  const isSelected = activeFilePath === node.path;

  if (node.isDir) {
    return (
      <div>
        <div
          onClick={() => onToggleFolder(node.path)}
          onContextMenu={(e) => onNodeContextMenu(e, node)}
          style={{ paddingLeft: `${level * 12 + 8}px` }}
          className="group flex items-center justify-between py-1 pr-2 hover:bg-workspace-surface cursor-pointer text-xs text-workspace-muted hover:text-workspace-text rounded transition-colors"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {isOpen ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0 text-zinc-500" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-zinc-500" />
            )}
            {isOpen ? (
              <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Folder className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span className="truncate font-medium">{node.name}</span>
          </div>

          <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onCreateFile(node.path, false);
              }}
              title="New File Inside"
              className="p-1 hover:bg-workspace-border rounded text-zinc-400 hover:text-zinc-200"
            >
              <Plus className="w-3 h-3" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onCreateFile(node.path, true);
              }}
              title="New Folder Inside"
              className="p-1 hover:bg-workspace-border rounded text-zinc-400 hover:text-zinc-200"
            >
              <FolderPlus className="w-3 h-3" />
            </button>
            <button
              onClick={(e) => onNodeContextMenu(e, node)}
              title="More Options"
              className="p-1 hover:bg-workspace-border rounded text-zinc-400 hover:text-zinc-200"
            >
              <Copy className="w-3 h-3" />
            </button>
          </div>
        </div>

        {isOpen && node.children && (
          <div>
            {node.children.map((child) => (
              <TreeNode
                key={child.path}
                node={child}
                level={level + 1}
                activeFilePath={activeFilePath}
                collapsedPaths={collapsedPaths}
                onToggleFolder={onToggleFolder}
                onOpenFile={onOpenFile}
                onCreateFile={onCreateFile}
                onRenameFile={onRenameFile}
                onDeleteFile={onDeleteFile}
                onNodeContextMenu={onNodeContextMenu}
                onCopyFullPath={onCopyFullPath}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      onClick={() => onOpenFile(node.path)}
      onContextMenu={(e) => onNodeContextMenu(e, node)}
      style={{ paddingLeft: `${level * 12 + 20}px` }}
      className={`group flex items-center justify-between py-1 pr-2 cursor-pointer text-xs rounded transition-colors ${
        isSelected
          ? 'bg-workspace-accent/20 text-blue-400 font-medium'
          : 'text-workspace-muted hover:text-workspace-text hover:bg-workspace-surface'
      }`}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        {getFileIcon(node.name)}
        <span className="truncate">{node.name}</span>
      </div>

      <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onCopyFullPath(node.path);
          }}
          title="Copy Full Path"
          className="p-1 hover:bg-workspace-border rounded text-zinc-400 hover:text-zinc-200"
        >
          <Copy className="w-3 h-3 text-emerald-400" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRenameFile(node.path);
          }}
          title="Rename"
          className="p-1 hover:bg-workspace-border rounded text-zinc-400 hover:text-zinc-200"
        >
          <FileEdit className="w-3 h-3" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDeleteFile(node.path);
          }}
          title="Delete"
          className="p-1 hover:bg-workspace-border rounded text-zinc-400 hover:text-red-400"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};

const getAllFolderPaths = (node: FileNode | null): string[] => {
  if (!node) return [];
  const paths: string[] = [];
  const traverse = (n: FileNode) => {
    if (n.isDir) {
      paths.push(n.path);
      if (n.children) {
        n.children.forEach(traverse);
      }
    }
  };
  traverse(node);
  return paths;
};

export const FileTree: React.FC<FileTreeProps> = ({
  root,
  workspaceRoot,
  activeFilePath,
  onOpenFile,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
  onRefresh,
  onCopyFileName,
  onCopyRelativePath,
  onCopyFullPath,
  onOpenExternal,
}) => {
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    node: FileNode;
  } | null>(null);

  const storageKey = useMemo(() => {
    const ws = workspaceRoot || root?.path || 'default';
    return `agy_collapsed_folders_${ws}`;
  }, [workspaceRoot, root?.path]);

  // Load persisted collapsed paths from localStorage; default empty means all folders expanded
  const [collapsedPaths, setCollapsedPaths] = useState<Set<string>>(() => {
    try {
      const ws = workspaceRoot || root?.path || 'default';
      const saved = localStorage.getItem(`agy_collapsed_folders_${ws}`);
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) return new Set<string>(arr);
      }
    } catch (e) {
      console.warn('Failed to load collapsed folders', e);
    }
    return new Set<string>();
  });

  // Reload persisted state when workspace changes
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) {
          setCollapsedPaths(new Set<string>(arr));
          return;
        }
      }
      setCollapsedPaths(new Set<string>());
    } catch (e) {
      console.warn('Failed to reload collapsed folders on workspace change', e);
    }
  }, [storageKey]);

  const persistCollapsedPaths = useCallback(
    (paths: Set<string>) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(Array.from(paths)));
      } catch (e) {
        console.warn('Failed to save collapsed folders to localStorage', e);
      }
    },
    [storageKey]
  );

  const handleToggleFolder = (path: string) => {
    setCollapsedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      persistCollapsedPaths(next);
      return next;
    });
  };

  const handleCollapseAll = () => {
    const all = getAllFolderPaths(root);
    const next = new Set(all);
    setCollapsedPaths(next);
    persistCollapsedPaths(next);
  };

  const handleExpandAll = () => {
    const next = new Set<string>();
    setCollapsedPaths(next);
    persistCollapsedPaths(next);
  };

  const handleNodeContextMenu = (e: React.MouseEvent, node: FileNode) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      node,
    });
  };

  const getContextMenuItems = (): (ContextMenuItem | 'separator')[] => {
    if (!contextMenu) return [];
    const { node } = contextMenu;
    const items: (ContextMenuItem | 'separator')[] = [];

    if (onOpenExternal) {
      items.push(
        {
          label: node.isDir ? 'Open Folder in File Manager' : 'Open in Default App',
          icon: <ExternalLink className="w-3.5 h-3.5 text-sky-400" />,
          onClick: () => onOpenExternal(node.path),
        },
        'separator'
      );
    }

    items.push(
      {
        label: 'Copy File Name',
        icon: <File className="w-3.5 h-3.5 text-blue-400" />,
        shortcut: 'Ctrl+Alt+N',
        onClick: () => onCopyFileName(node.path),
      },
      {
        label: 'Copy Relative Path',
        icon: <Folder className="w-3.5 h-3.5 text-amber-400" />,
        shortcut: 'Ctrl+Alt+Shift+C',
        onClick: () => onCopyRelativePath(node.path),
      },
      {
        label: 'Copy Full Path',
        icon: <Copy className="w-3.5 h-3.5 text-emerald-400" />,
        shortcut: 'Ctrl+Alt+C',
        onClick: () => onCopyFullPath(node.path),
      },
      'separator',
      {
        label: 'Rename',
        icon: <FileEdit className="w-3.5 h-3.5" />,
        onClick: () => onRenameFile(node.path),
      },
      {
        label: 'Delete',
        icon: <Trash2 className="w-3.5 h-3.5 text-red-400" />,
        danger: true,
        onClick: () => onDeleteFile(node.path),
      }
    );

    return items;
  };

  return (
    <div className="flex flex-col h-full bg-workspace-bg border-r border-workspace-border select-none">
      <div className="flex items-center justify-between px-3 py-2 border-b border-workspace-border">
        <span className="text-xs font-semibold tracking-wider uppercase text-workspace-muted">
          Explorer
        </span>
        <div className="flex items-center gap-1">
          <button
            onClick={handleExpandAll}
            title="Expand All Folders"
            className="p-1 hover:bg-workspace-surface text-workspace-muted hover:text-workspace-text rounded transition-colors"
          >
            <ChevronsUpDown className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleCollapseAll}
            title="Collapse All Folders"
            className="p-1 hover:bg-workspace-surface text-workspace-muted hover:text-workspace-text rounded transition-colors"
          >
            <ChevronsDownUp className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onCreateFile('', false)}
            title="New File (Root)"
            className="p-1 hover:bg-workspace-surface text-workspace-muted hover:text-workspace-text rounded transition-colors"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            onClick={() => onCreateFile('', true)}
            title="New Folder (Root)"
            className="p-1 hover:bg-workspace-surface text-workspace-muted hover:text-workspace-text rounded transition-colors"
          >
            <FolderPlus className="w-4 h-4" />
          </button>
          <button
            onClick={onRefresh}
            title="Refresh Explorer"
            className="p-1 hover:bg-workspace-surface text-workspace-muted hover:text-workspace-text rounded transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-1 py-2">
        {root?.children?.map((child) => (
          <TreeNode
            key={child.path}
            node={child}
            level={0}
            activeFilePath={activeFilePath}
            collapsedPaths={collapsedPaths}
            onToggleFolder={handleToggleFolder}
            onOpenFile={onOpenFile}
            onCreateFile={onCreateFile}
            onRenameFile={onRenameFile}
            onDeleteFile={onDeleteFile}
            onNodeContextMenu={handleNodeContextMenu}
            onCopyFullPath={onCopyFullPath}
          />
        ))}
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={getContextMenuItems()}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  );
};
