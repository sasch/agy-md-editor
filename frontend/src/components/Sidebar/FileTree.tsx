import React, { useState } from 'react';
import { FileNode } from '../../types/workspace';
import {
  Folder,
  FolderOpen,
  FileText,
  FileCode,
  Image,
  ChevronRight,
  ChevronDown,
  Plus,
  FolderPlus,
  RefreshCw,
  Trash2,
  FileEdit,
} from 'lucide-react';

interface FileTreeProps {
  root: FileNode | null;
  activeFilePath?: string;
  onOpenFile: (path: string) => void;
  onCreateFile: (parentPath: string, isDir: boolean) => void;
  onRenameFile: (oldPath: string) => void;
  onDeleteFile: (path: string) => void;
  onRefresh: () => void;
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
  onOpenFile: (path: string) => void;
  onCreateFile: (parentPath: string, isDir: boolean) => void;
  onRenameFile: (oldPath: string) => void;
  onDeleteFile: (path: string) => void;
}

const TreeNode: React.FC<TreeNodeProps> = ({
  node,
  level,
  activeFilePath,
  onOpenFile,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
}) => {
  const [isOpen, setIsOpen] = useState(level < 2); // Auto-expand first 2 levels

  const isSelected = activeFilePath === node.path;

  if (node.isDir) {
    return (
      <div>
        <div
          onClick={() => setIsOpen(!isOpen)}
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

          <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onCreateFile(node.path, false);
              }}
              title="New File in folder"
              className="p-0.5 hover:bg-workspace-border rounded text-zinc-400 hover:text-zinc-200"
            >
              <Plus className="w-3 h-3" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onCreateFile(node.path, true);
              }}
              title="New Folder in folder"
              className="p-0.5 hover:bg-workspace-border rounded text-zinc-400 hover:text-zinc-200"
            >
              <FolderPlus className="w-3 h-3" />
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
                onOpenFile={onOpenFile}
                onCreateFile={onCreateFile}
                onRenameFile={onRenameFile}
                onDeleteFile={onDeleteFile}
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

      <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRenameFile(node.path);
          }}
          title="Rename"
          className="p-0.5 hover:bg-workspace-border rounded text-zinc-400 hover:text-zinc-200"
        >
          <FileEdit className="w-3 h-3" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDeleteFile(node.path);
          }}
          title="Delete"
          className="p-0.5 hover:bg-workspace-border rounded text-zinc-400 hover:text-red-400"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};

export const FileTree: React.FC<FileTreeProps> = ({
  root,
  activeFilePath,
  onOpenFile,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
  onRefresh,
}) => {
  return (
    <div className="flex flex-col h-full bg-workspace-bg border-r border-workspace-border select-none">
      <div className="flex items-center justify-between px-3 py-2 border-b border-workspace-border">
        <span className="text-xs font-semibold tracking-wider uppercase text-workspace-muted">
          Explorer
        </span>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onCreateFile('', false)}
            title="New File in Root"
            className="p-1 hover:bg-workspace-surface rounded text-workspace-muted hover:text-workspace-text"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onCreateFile('', true)}
            title="New Folder in Root"
            className="p-1 hover:bg-workspace-surface rounded text-workspace-muted hover:text-workspace-text"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onRefresh}
            title="Refresh Explorer"
            className="p-1 hover:bg-workspace-surface rounded text-workspace-muted hover:text-workspace-text"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-1 py-2">
        {root?.children && root.children.length > 0 ? (
          root.children.map((child) => (
            <TreeNode
              key={child.path}
              node={child}
              level={0}
              activeFilePath={activeFilePath}
              onOpenFile={onOpenFile}
              onCreateFile={onCreateFile}
              onRenameFile={onRenameFile}
              onDeleteFile={onDeleteFile}
            />
          ))
        ) : (
          <div className="p-4 text-center text-xs text-zinc-500">
            No files in workspace.<br />
            Click <span className="text-blue-400">+</span> above to create one.
          </div>
        )}
      </div>
    </div>
  );
};
