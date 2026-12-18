import React, { useState, useEffect, useMemo, useRef } from 'react';
import Fuse from 'fuse.js';
import { FileNode } from '../../types/workspace';
import { computeRelativeLink } from '../../utils/path';
import { Link2, Search, FileText, Globe, X } from 'lucide-react';

interface LinkNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  root: FileNode | null;
  currentFilePath: string;
  selectedText?: string;
  onInsertLink: (text: string, href: string) => void;
}

interface FlatFile {
  name: string;
  path: string;
}

function getMarkdownFiles(node: FileNode | null): FlatFile[] {
  if (!node) return [];
  const list: FlatFile[] = [];

  function recurse(n: FileNode) {
    if (!n.isDir) {
      if (n.name.endsWith('.md') || n.name.endsWith('.markdown')) {
        list.push({ name: n.name, path: n.path });
      }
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

export const LinkNoteModal: React.FC<LinkNoteModalProps> = ({
  isOpen,
  onClose,
  root,
  currentFilePath,
  selectedText = '',
  onInsertLink,
}) => {
  const [query, setQuery] = useState('');
  const [labelText, setLabelText] = useState(selectedText);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const files = useMemo(() => getMarkdownFiles(root), [root]);

  const fuse = useMemo(() => {
    return new Fuse(files, {
      keys: ['name', 'path'],
      threshold: 0.4,
    });
  }, [files]);

  const searchResults = useMemo(() => {
    if (!query.trim()) return files.slice(0, 15);
    return fuse.search(query).map((res) => res.item).slice(0, 15);
  }, [query, fuse, files]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setLabelText(selectedText);
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen, selectedText]);

  if (!isOpen) return null;

  const handleSelectNote = (targetPath: string, targetName: string) => {
    const relLink = computeRelativeLink(currentFilePath, targetPath);
    const cleanName = targetName.replace(/\.md$/i, '');
    const finalLabel = labelText.trim() || cleanName;
    onInsertLink(finalLabel, relLink);
    onClose();
  };

  const handleCustomUrl = (url: string) => {
    const finalLabel = labelText.trim() || url;
    onInsertLink(finalLabel, url);
    onClose();
  };

  const isWebUrl = query.startsWith('http://') || query.startsWith('https://');

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev < searchResults.length - 1 ? prev + 1 : prev));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (isWebUrl) {
        handleCustomUrl(query);
      } else if (searchResults[selectedIndex]) {
        handleSelectNote(searchResults[selectedIndex].path, searchResults[selectedIndex].name);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-24 px-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-workspace-surface border border-workspace-border rounded-xl shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-workspace-border">
          <div className="flex items-center gap-2 text-xs font-semibold text-workspace-text">
            <Link2 className="w-4 h-4 text-blue-400" />
            <span>Insert Note or Web Link (Ctrl+K)</span>
          </div>
          <button onClick={onClose} className="text-zinc-500 hover:text-zinc-300 p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Inputs */}
        <div className="p-3 border-b border-workspace-border space-y-2 bg-workspace-bg/40">
          <div>
            <label className="text-[10px] text-zinc-500 uppercase font-semibold">Link Label Text</label>
            <input
              type="text"
              value={labelText}
              onChange={(e) => setLabelText(e.target.value)}
              placeholder="Display text (defaults to note name)"
              className="w-full bg-workspace-surface border border-workspace-border rounded px-2.5 py-1 text-xs text-zinc-200 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="text-[10px] text-zinc-500 uppercase font-semibold">Search Note or Web URL</label>
            <div className="relative">
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Type note name to link... (e.g. Linux toDo or https://...)"
                className="w-full bg-workspace-surface border border-workspace-border rounded pl-8 pr-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500"
              />
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-2.5" />
            </div>
          </div>
        </div>

        {/* Results */}
        <div className="max-h-64 overflow-y-auto p-1">
          {isWebUrl ? (
            <div
              onClick={() => handleCustomUrl(query)}
              className="flex items-center gap-2 px-3 py-2 rounded bg-blue-600/20 text-blue-300 text-xs cursor-pointer hover:bg-blue-600/30"
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>Link to web address: <strong className="font-mono">{query}</strong></span>
            </div>
          ) : searchResults.length > 0 ? (
            searchResults.map((file, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <div
                  key={file.path}
                  onClick={() => handleSelectNote(file.path, file.name)}
                  className={`flex items-center justify-between px-3 py-2 rounded cursor-pointer text-xs transition-colors ${
                    isSelected
                      ? 'bg-blue-600 text-white font-medium'
                      : 'text-zinc-300 hover:bg-workspace-surface'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-3.5 h-3.5 shrink-0 text-blue-400" />
                    <span className="truncate">{file.name.replace(/\.md$/i, '')}</span>
                  </div>
                  <span
                    className={`text-[10px] truncate max-w-[200px] ml-2 ${
                      isSelected ? 'text-blue-100' : 'text-zinc-500 font-mono'
                    }`}
                  >
                    {file.path}
                  </span>
                </div>
              );
            })
          ) : (
            <div className="p-4 text-center text-xs text-zinc-500">
              No matching markdown notes found.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
