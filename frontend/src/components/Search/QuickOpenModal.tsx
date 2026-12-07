import React, { useState, useEffect, useMemo, useRef } from 'react';
import Fuse from 'fuse.js';
import { FileNode } from '../../types/workspace';
import { Search, FileText, Workflow, PenTool, Clock, Pin } from 'lucide-react';
import { isExcalidrawFile, isMermaidFile } from '../../utils/diagramFiles';
import { RecentFileEntry, formatCompactRelativeTime } from '../../utils/recentFiles';

interface QuickOpenModalProps {
  isOpen: boolean;
  onClose: () => void;
  root: FileNode | null;
  recentFiles?: RecentFileEntry[];
  onOpenFile: (path: string) => void;
}

interface FlatFile {
  name: string;
  path: string;
  isRecent?: boolean;
  pinned?: boolean;
  lastUsedAt?: number;
}

function flattenFiles(node: FileNode | null): FlatFile[] {
  if (!node) return [];
  const list: FlatFile[] = [];

  function recurse(n: FileNode) {
    if (!n.isDir) {
      list.push({ name: n.name, path: n.path });
    }
    if (n.children) {
      for (const child of n.children) {
        recurse(child);
      }
    }
  }

  recurse(node);
  return list;
}

export const QuickOpenModal: React.FC<QuickOpenModalProps> = ({
  isOpen,
  onClose,
  root,
  recentFiles = [],
  onOpenFile,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const allFiles = useMemo(() => flattenFiles(root), [root]);

  const recentByPath = useMemo(() => {
    const map = new Map<string, RecentFileEntry>();
    for (const entry of recentFiles) {
      map.set(entry.path, entry);
    }
    return map;
  }, [recentFiles]);

  const fuse = useMemo(() => {
    return new Fuse(allFiles, {
      keys: ['name', 'path'],
      threshold: 0.4,
    });
  }, [allFiles]);

  const { results, recentCount } = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      const recentItems: FlatFile[] = recentFiles.slice(0, 12).map((entry) => ({
        name: entry.path.split(/[/\\]/).pop() || entry.path,
        path: entry.path,
        isRecent: true,
        pinned: Boolean(entry.pinned),
        lastUsedAt: entry.lastUsedAt,
      }));
      const seen = new Set(recentItems.map((item) => item.path));
      const remainingLimit = Math.max(0, 15 - recentItems.length);
      const otherItems = allFiles
        .filter((f) => !seen.has(f.path))
        .slice(0, remainingLimit);
      return {
        results: [...recentItems, ...otherItems],
        recentCount: recentItems.length,
      };
    }

    const matched = fuse
      .search(trimmed)
      .slice(0, 15)
      .map((res) => {
        const recent = recentByPath.get(res.item.path);
        return recent
          ? {
              ...res.item,
              isRecent: true,
              pinned: Boolean(recent.pinned),
              lastUsedAt: recent.lastUsedAt,
            }
          : res.item;
      });
    return { results: matched, recentCount: 0 };
  }, [query, fuse, allFiles, recentFiles, recentByPath]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!isOpen) return null;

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
        onOpenFile(results[selectedIndex].path);
        onClose();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  const isEmptyQuery = !query.trim();

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-20 px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-workspace-surface border border-workspace-border rounded-lg shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="flex items-center px-3 py-2.5 border-b border-workspace-border gap-2">
          <Search className="w-4 h-4 text-workspace-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search files or pick a recent file... (Esc to cancel)"
            className="w-full bg-transparent text-sm text-workspace-text focus:outline-none placeholder:text-zinc-500"
          />
        </div>

        <div className="max-h-80 overflow-y-auto p-1">
          {results.length > 0 ? (
            results.map((file, idx) => {
              const isSelected = idx === selectedIndex;
              const showRecentHeader = isEmptyQuery && recentCount > 0 && idx === 0;
              const showAllFilesHeader = isEmptyQuery && recentCount > 0 && idx === recentCount;

              return (
                <React.Fragment key={file.path}>
                  {showRecentHeader && (
                    <div className="px-3 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                      <Clock className="w-3 h-3 text-blue-400/80" />
                      <span>Recent Files</span>
                    </div>
                  )}
                  {showAllFilesHeader && (
                    <div className="px-3 pt-2 pb-1 mt-1 border-t border-workspace-border/70 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      Workspace Files
                    </div>
                  )}
                  <div
                    onClick={() => {
                      onOpenFile(file.path);
                      onClose();
                    }}
                    className={`flex items-center justify-between px-3 py-2 rounded cursor-pointer text-xs transition-colors ${
                      isSelected
                        ? 'bg-workspace-accent text-white font-medium'
                        : 'text-workspace-muted hover:bg-workspace-border/50 hover:text-workspace-text'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isExcalidrawFile(file.name) ? (
                        <PenTool className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-white' : 'text-indigo-400'}`} />
                      ) : isMermaidFile(file.name) ? (
                        <Workflow className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-white' : 'text-purple-400'}`} />
                      ) : (
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">{file.name}</span>
                      {file.pinned ? (
                        <Pin className={`w-3 h-3 shrink-0 ${isSelected ? 'text-amber-200' : 'text-amber-400'}`} />
                      ) : file.isRecent && !isEmptyQuery ? (
                        <Clock className={`w-3 h-3 shrink-0 ${isSelected ? 'text-blue-200' : 'text-zinc-500'}`} />
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2 ml-2 shrink-0">
                      <span
                        className={`text-[10px] truncate max-w-[200px] ${
                          isSelected ? 'text-blue-100' : 'text-zinc-500'
                        }`}
                      >
                        {file.path}
                      </span>
                      {file.isRecent && file.lastUsedAt && (
                        <span
                          className={`text-[10px] font-mono ${
                            isSelected ? 'text-blue-100/90' : 'text-zinc-500'
                          }`}
                        >
                          {formatCompactRelativeTime(file.lastUsedAt)}
                        </span>
                      )}
                    </div>
                  </div>
                </React.Fragment>
              );
            })
          ) : (
            <div className="p-4 text-center text-xs text-zinc-500">
              No matching files found.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
