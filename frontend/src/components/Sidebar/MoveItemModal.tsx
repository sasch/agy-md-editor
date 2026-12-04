import React, { useState, useEffect, useMemo, useRef } from 'react';
import Fuse from 'fuse.js';
import { FileNode } from '../../types/workspace';
import { Folder, FolderInput, Search, X } from 'lucide-react';

export interface MoveTargetItem {
  path: string;
  name: string;
  isDir: boolean;
}

interface MoveItemModalProps {
  isOpen: boolean;
  item: MoveTargetItem | null;
  root: FileNode | null;
  onClose: () => void;
  onMove: (sourcePath: string, targetDirPath: string) => void;
}

interface FolderDestination {
  name: string;
  path: string; // '' for workspace root
  displayPath: string;
}

function getParentDir(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? '' : path.slice(0, idx);
}

function collectValidFolders(
  root: FileNode | null,
  item: MoveTargetItem | null
): FolderDestination[] {
  if (!root || !item) return [];

  const currentParent = getParentDir(item.path);
  const destinations: FolderDestination[] = [];

  // Workspace root is a valid destination unless the item is already at root
  if (currentParent !== '') {
    destinations.push({
      name: root.name || 'Workspace Root',
      path: '',
      displayPath: '/ (Workspace Root)',
    });
  }

  const folderList: FolderDestination[] = [];
  const traverse = (node: FileNode) => {
    if (node.isDir && node.path !== '') {
      const isCurrentParent = node.path === currentParent;
      const isSelfOrDescendant =
        item.isDir &&
        (node.path === item.path || node.path.startsWith(`${item.path}/`));

      if (!isCurrentParent && !isSelfOrDescendant) {
        folderList.push({
          name: node.name,
          path: node.path,
          displayPath: node.path,
        });
      }
    }
    if (node.children) {
      for (const child of node.children) {
        traverse(child);
      }
    }
  };

  traverse(root);
  folderList.sort((a, b) =>
    a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' })
  );

  return [...destinations, ...folderList];
}

export const MoveItemModal: React.FC<MoveItemModalProps> = ({
  isOpen,
  item,
  root,
  onClose,
  onMove,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const folders = useMemo(() => collectValidFolders(root, item), [root, item]);

  const fuse = useMemo(() => {
    return new Fuse(folders, {
      keys: ['name', 'displayPath', 'path'],
      threshold: 0.4,
    });
  }, [folders]);

  const results = useMemo(() => {
    if (!query.trim()) return folders;
    return fuse.search(query).map((res) => res.item);
  }, [query, fuse, folders]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen, item?.path]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!isOpen || !item) return null;

  const handleSelect = (dest: FolderDestination) => {
    onMove(item.path, dest.path);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev < results.length - 1 ? prev + 1 : prev));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[selectedIndex]) {
        handleSelect(results[selectedIndex]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-20 px-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-workspace-surface border border-workspace-border rounded-xl shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-workspace-border">
          <div className="flex items-center gap-2 text-xs font-semibold text-workspace-text min-w-0">
            <FolderInput className="w-4 h-4 text-blue-400 shrink-0" />
            <span className="truncate">
              Move <span className="text-blue-300">{item.name}</span> to...
            </span>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-500 hover:text-zinc-300 p-1 rounded"
            title="Cancel (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search input */}
        <div className="flex items-center px-3 py-2 border-b border-workspace-border gap-2 bg-workspace-bg/40">
          <Search className="w-4 h-4 text-workspace-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Filter destination folders... (Enter to move, Esc to cancel)"
            className="w-full bg-transparent text-xs text-workspace-text focus:outline-none placeholder:text-zinc-500"
          />
        </div>

        {/* Folder list */}
        <div className="max-h-72 overflow-y-auto p-1">
          {results.length > 0 ? (
            results.map((dest, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <div
                  key={dest.path || '__root__'}
                  onClick={() => handleSelect(dest)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`flex items-center justify-between px-3 py-2 rounded cursor-pointer text-xs transition-colors ${
                    isSelected
                      ? 'bg-blue-600 text-white font-medium'
                      : 'text-zinc-300 hover:bg-workspace-border/50'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Folder
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected ? 'text-amber-200' : 'text-amber-400'
                      }`}
                    />
                    <span className="truncate">{dest.displayPath}</span>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="p-4 text-center text-xs text-zinc-500">
              {folders.length === 0
                ? 'No other destination folders available.'
                : 'No matching folders found.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
