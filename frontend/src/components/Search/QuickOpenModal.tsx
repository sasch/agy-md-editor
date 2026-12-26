import React, { useState, useEffect, useMemo, useRef } from 'react';
import Fuse from 'fuse.js';
import { FileNode } from '../../types/workspace';
import { BookmarksData } from '../../types/bookmarks';
import { Search, FileText, Workflow, PenTool, Clock, Pin, Bookmark } from 'lucide-react';
import { isExcalidrawFile, isMermaidFile } from '../../utils/diagramFiles';
import { RecentFileEntry, formatCompactRelativeTime } from '../../utils/recentFiles';
import { isPathInTree } from '../../utils/fileTreeUtils';

interface QuickOpenModalProps {
  isOpen: boolean;
  onClose: () => void;
  root: FileNode | null;
  recentFiles?: RecentFileEntry[];
  bookmarks?: BookmarksData;
  onOpenFile: (path: string) => void;
}

interface FlatFile {
  name: string;
  path: string;
  isPinnedSection?: boolean;
  isRecent?: boolean;
  pinned?: boolean;
  groupNames?: string[];
  bookmarkLabels?: string[];
  customLabel?: string;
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
  bookmarks,
  onOpenFile,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const pinnedMap = useMemo(() => {
    const map = new Map<string, string>();
    if (bookmarks) {
      for (const entry of bookmarks.pinned) {
        map.set(entry.path, entry.label || '');
      }
    }
    return map;
  }, [bookmarks]);

  const groupsByPath = useMemo(() => {
    const map = new Map<string, { groupNames: string[]; labels: string[] }>();
    if (bookmarks) {
      for (const group of bookmarks.groups) {
        for (const item of group.items) {
          if (item.isDir) continue;
          const existing = map.get(item.path) || { groupNames: [], labels: [] };
          existing.groupNames.push(group.name);
          if (item.label) existing.labels.push(item.label);
          map.set(item.path, existing);
        }
      }
    }
    return map;
  }, [bookmarks]);

  const allFiles = useMemo(() => {
    return flattenFiles(root).map((file) => {
      const pinLabel = pinnedMap.get(file.path);
      const grpInfo = groupsByPath.get(file.path);
      const labels = [
        ...(pinLabel ? [pinLabel] : []),
        ...(grpInfo?.labels || []),
      ];
      return {
        ...file,
        pinned: pinLabel !== undefined,
        groupNames: grpInfo?.groupNames || [],
        bookmarkLabels: labels,
        customLabel: pinLabel || grpInfo?.labels[0] || undefined,
      };
    });
  }, [root, pinnedMap, groupsByPath]);

  const recentByPath = useMemo(() => {
    const map = new Map<string, RecentFileEntry>();
    for (const entry of recentFiles) {
      map.set(entry.path, entry);
    }
    return map;
  }, [recentFiles]);

  const fuse = useMemo(() => {
    return new Fuse(allFiles, {
      keys: ['name', 'path', 'bookmarkLabels', 'groupNames'],
      threshold: 0.4,
    });
  }, [allFiles]);

  const { results, pinnedCount, recentCount } = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      const pinnedItems: FlatFile[] = [];
      if (bookmarks) {
        for (const entry of bookmarks.pinned) {
          if (!isPathInTree(root, entry.path)) continue;
          const grpInfo = groupsByPath.get(entry.path);
          const recent = recentByPath.get(entry.path);
          pinnedItems.push({
            name: entry.path.split(/[/\\]/).pop() || entry.path,
            path: entry.path,
            isPinnedSection: true,
            pinned: true,
            groupNames: grpInfo?.groupNames || [],
            customLabel: entry.label || grpInfo?.labels[0] || undefined,
            lastUsedAt: recent?.lastUsedAt,
          });
        }
      }

      const seen = new Set(pinnedItems.map((item) => item.path));
      const recentItems: FlatFile[] = [];
      for (const entry of recentFiles) {
        if (seen.has(entry.path)) continue;
        if (recentItems.length >= 12) break;
        seen.add(entry.path);
        const grpInfo = groupsByPath.get(entry.path);
        recentItems.push({
          name: entry.path.split(/[/\\]/).pop() || entry.path,
          path: entry.path,
          isRecent: true,
          pinned: Boolean(entry.pinned) || pinnedMap.has(entry.path),
          groupNames: grpInfo?.groupNames || [],
          customLabel: pinnedMap.get(entry.path) || grpInfo?.labels[0] || undefined,
          lastUsedAt: entry.lastUsedAt,
        });
      }

      const remainingLimit = Math.max(0, 20 - pinnedItems.length - recentItems.length);
      const otherItems = allFiles
        .filter((f) => !seen.has(f.path))
        .slice(0, remainingLimit);
      return {
        results: [...pinnedItems, ...recentItems, ...otherItems],
        pinnedCount: pinnedItems.length,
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
              pinned: Boolean(recent.pinned) || Boolean(res.item.pinned),
              lastUsedAt: recent.lastUsedAt,
            }
          : res.item;
      });
    return { results: matched, pinnedCount: 0, recentCount: 0 };
  }, [query, fuse, allFiles, bookmarks, root, recentFiles, recentByPath, pinnedMap, groupsByPath]);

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
            placeholder="Search files, labels, or bookmark groups... (Esc to cancel)"
            className="w-full bg-transparent text-sm text-workspace-text focus:outline-none placeholder:text-zinc-500"
          />
        </div>

        <div className="max-h-80 overflow-y-auto p-1">
          {results.length > 0 ? (
            results.map((file, idx) => {
              const isSelected = idx === selectedIndex;
              const showPinnedHeader = isEmptyQuery && pinnedCount > 0 && idx === 0;
              const showRecentHeader = isEmptyQuery && recentCount > 0 && idx === pinnedCount;
              const showAllFilesHeader =
                isEmptyQuery && (pinnedCount > 0 || recentCount > 0) && idx === pinnedCount + recentCount;
              const groupList = file.groupNames || [];

              return (
                <React.Fragment key={file.path}>
                  {showPinnedHeader && (
                    <div className="px-3 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                      <Pin className="w-3 h-3 text-amber-400" />
                      <span>Pinned Notes</span>
                    </div>
                  )}
                  {showRecentHeader && (
                    <div
                      className={`px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5 ${
                        pinnedCount > 0 ? 'pt-2 mt-1 border-t border-workspace-border/70' : 'pt-1'
                      }`}
                    >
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
                      <span className="truncate">{file.customLabel || file.name}</span>
                      {file.customLabel && (
                        <span
                          className={`text-[10px] truncate shrink-0 max-w-[120px] ${
                            isSelected ? 'text-blue-100/85' : 'text-zinc-500'
                          }`}
                        >
                          {file.name}
                        </span>
                      )}
                      {file.pinned ? (
                        <Pin className={`w-3 h-3 shrink-0 ${isSelected ? 'text-amber-200' : 'text-amber-400'}`} />
                      ) : file.isRecent && !isEmptyQuery ? (
                        <Clock className={`w-3 h-3 shrink-0 ${isSelected ? 'text-blue-200' : 'text-zinc-500'}`} />
                      ) : null}
                      {groupList.length > 0 && (
                        <span
                          title={`Groups: ${groupList.join(', ')}`}
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] shrink-0 ${
                            isSelected
                              ? 'bg-white/20 text-white'
                              : 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                          }`}
                        >
                          <Bookmark className="w-2.5 h-2.5" />
                          <span className="truncate max-w-[80px]">
                            {groupList.length === 1 ? groupList[0] : groupList.length}
                          </span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 ml-2 shrink-0">
                      <span
                        className={`text-[10px] truncate max-w-[180px] ${
                          isSelected ? 'text-blue-100' : 'text-zinc-500'
                        }`}
                      >
                        {file.path}
                      </span>
                      {(file.isRecent || file.isPinnedSection) && file.lastUsedAt && (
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
