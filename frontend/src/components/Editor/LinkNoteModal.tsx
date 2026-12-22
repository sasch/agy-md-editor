import React, { useState, useEffect, useMemo, useRef } from 'react';
import Fuse from 'fuse.js';
import { FileNode } from '../../types/workspace';
import { computeRelativeLink } from '../../utils/path';
import {
  buildLocalLinkInsertion,
  isAbsoluteLocalTarget,
  stripSurroundingQuotes,
} from '../../utils/localLinks';
import { Link2, Search, FileText, Globe, X, File, Workflow, PenTool, HardDrive } from 'lucide-react';

interface LinkNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  root: FileNode | null;
  workspacePath?: string;
  currentFilePath: string;
  selectedText?: string;
  onInsertLink: (text: string, href: string) => void;
}

interface FlatFile {
  name: string;
  path: string;
  isNote: boolean;
}

function getWorkspaceFiles(node: FileNode | null): FlatFile[] {
  if (!node) return [];
  const list: FlatFile[] = [];

  function recurse(n: FileNode) {
    if (!n.isDir) {
      const lower = n.name.toLowerCase();
      const isNote =
        (lower.endsWith('.md') || lower.endsWith('.markdown')) &&
        !lower.endsWith('.excalidraw.md');
      list.push({ name: n.name, path: n.path, isNote });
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
  workspacePath,
  currentFilePath,
  selectedText = '',
  onInsertLink,
}) => {
  const [query, setQuery] = useState('');
  const [labelText, setLabelText] = useState(selectedText);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const files = useMemo(() => getWorkspaceFiles(root), [root]);

  const fuse = useMemo(() => {
    return new Fuse(files, {
      keys: ['name', 'path'],
      threshold: 0.4,
      ignoreLocation: true,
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

  const trimmedQuery = query.trim();
  const isWebUrl =
    trimmedQuery.startsWith('http://') ||
    trimmedQuery.startsWith('https://') ||
    trimmedQuery.startsWith('mailto:');
  const cleanedLocalQuery = stripSurroundingQuotes(trimmedQuery);
  const isLocalPath = !isWebUrl && isAbsoluteLocalTarget(cleanedLocalQuery);
  const localInsertion = isLocalPath
    ? buildLocalLinkInsertion(cleanedLocalQuery, workspacePath, currentFilePath, labelText)
    : null;

  const handleSelectFile = (file: FlatFile) => {
    const relLink = computeRelativeLink(currentFilePath, file.path);
    const defaultLabel = file.isNote ? file.name.replace(/\.(md|markdown)$/i, '') : file.name;
    const finalLabel = labelText.trim() || defaultLabel;
    onInsertLink(finalLabel, relLink);
    onClose();
  };

  const handleCustomUrl = (url: string) => {
    const finalLabel = labelText.trim() || url;
    onInsertLink(finalLabel, url);
    onClose();
  };

  const handleLocalPath = () => {
    if (!localInsertion) return;
    onInsertLink(localInsertion.label, localInsertion.href);
    onClose();
  };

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
        handleCustomUrl(trimmedQuery);
      } else if (localInsertion) {
        handleLocalPath();
      } else if (searchResults[selectedIndex]) {
        handleSelectFile(searchResults[selectedIndex]);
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
            <span>Insert Link (Ctrl+K)</span>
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
            <label className="text-[10px] text-zinc-500 uppercase font-semibold">Search File, Local Path, or Web URL</label>
            <div className="relative">
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Search note/file, paste local path (G:\..., /path, file://...), or https://..."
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
              onClick={() => handleCustomUrl(trimmedQuery)}
              className="flex items-center gap-2 px-3 py-2 rounded bg-blue-600/20 text-blue-300 text-xs cursor-pointer hover:bg-blue-600/30"
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Link to web address: <strong className="font-mono">{trimmedQuery}</strong></span>
            </div>
          ) : localInsertion ? (
            <div
              onClick={handleLocalPath}
              className="flex items-start gap-2 px-3 py-2 rounded bg-emerald-600/20 text-emerald-300 text-xs cursor-pointer hover:bg-emerald-600/30"
            >
              <HardDrive className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div>
                  {localInsertion.isWorkspaceRelative ? 'Link to workspace file:' : 'Link to local file:'}{' '}
                  <strong className="font-semibold text-emerald-200">{localInsertion.label}</strong>
                </div>
                <div className="text-[10px] font-mono text-emerald-200/75 truncate">
                  {localInsertion.displayPath}
                </div>
              </div>
            </div>
          ) : searchResults.length > 0 ? (
            searchResults.map((file, idx) => {
              const isSelected = idx === selectedIndex;
              const lowerName = file.name.toLowerCase();
              const isHtml = lowerName.endsWith('.html') || lowerName.endsWith('.htm');
              const isMermaid = lowerName.endsWith('.mmd') || lowerName.endsWith('.mermaid');
              const isExcalidraw =
                lowerName.endsWith('.excalidraw') || lowerName.endsWith('.excalidraw.md');
              return (
                <div
                  key={file.path}
                  onClick={() => handleSelectFile(file)}
                  className={`flex items-center justify-between px-3 py-2 rounded cursor-pointer text-xs transition-colors ${
                    isSelected
                      ? 'bg-blue-600 text-white font-medium'
                      : 'text-zinc-300 hover:bg-workspace-surface'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {file.isNote ? (
                      <FileText className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-white' : 'text-blue-400'}`} />
                    ) : isHtml ? (
                      <Globe className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-white' : 'text-amber-400'}`} />
                    ) : isMermaid ? (
                      <Workflow className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-white' : 'text-purple-400'}`} />
                    ) : isExcalidraw ? (
                      <PenTool className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-white' : 'text-indigo-400'}`} />
                    ) : (
                      <File className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-white' : 'text-emerald-400'}`} />
                    )}
                    <span className="truncate">
                      {file.isNote ? file.name.replace(/\.(md|markdown)$/i, '') : file.name}
                    </span>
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
              No matching workspace files found.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
