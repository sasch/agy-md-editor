import React, { useState, useEffect, useMemo, useRef } from 'react';
import Fuse from 'fuse.js';
import { FileNode } from '../../types/workspace';
import { Search, FileText, Workflow, PenTool } from 'lucide-react';
import { isExcalidrawFile, isMermaidFile } from '../../utils/diagramFiles';

interface QuickOpenModalProps {
  isOpen: boolean;
  onClose: () => void;
  root: FileNode | null;
  onOpenFile: (path: string) => void;
}

interface FlatFile {
  name: string;
  path: string;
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
  onOpenFile,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const allFiles = useMemo(() => flattenFiles(root), [root]);

  const fuse = useMemo(() => {
    return new Fuse(allFiles, {
      keys: ['name', 'path'],
      threshold: 0.4,
    });
  }, [allFiles]);

  const results = useMemo(() => {
    if (!query.trim()) return allFiles.slice(0, 15);
    return fuse.search(query).map((res) => res.item).slice(0, 15);
  }, [query, fuse, allFiles]);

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
            placeholder="Type a file name to open... (Esc to cancel)"
            className="w-full bg-transparent text-sm text-workspace-text focus:outline-none placeholder:text-zinc-500"
          />
        </div>

        <div className="max-h-80 overflow-y-auto p-1">
          {results.length > 0 ? (
            results.map((file, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <div
                  key={file.path}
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
                  </div>
                  <span
                    className={`text-[10px] truncate max-w-[200px] ml-2 ${
                      isSelected ? 'text-blue-100' : 'text-zinc-500'
                    }`}
                  >
                    {file.path}
                  </span>
                </div>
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
