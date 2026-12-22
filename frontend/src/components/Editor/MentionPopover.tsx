import React, { useEffect, useRef } from 'react';
import Fuse from 'fuse.js';
import { FileText, UserPlus, CheckSquare, SlidersHorizontal, File, Globe, Workflow, PenTool } from 'lucide-react';
import { FileNode } from '../../types/workspace';
import { Person } from '../../types/people';
import {
  getDeterministicColor,
  getPersonInitials,
  isPersonPath,
} from '../../utils/peopleUtils';

export interface MentionFlatNote {
  name: string;
  path: string;
}

export interface MentionFlatFile {
  name: string;
  path: string;
}

export type MentionItem =
  | { kind: 'person'; person: Person }
  | { kind: 'note'; note: MentionFlatNote }
  | { kind: 'file'; file: MentionFlatFile }
  | { kind: 'create-person'; name: string };

function isRegularMarkdownNote(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    (lower.endsWith('.md') || lower.endsWith('.markdown')) &&
    !lower.endsWith('.excalidraw.md')
  );
}

export function collectWorkspaceNotes(
  root: FileNode | null,
  peopleFolder: string
): MentionFlatNote[] {
  if (!root) return [];
  const list: MentionFlatNote[] = [];

  const recurse = (node: FileNode) => {
    if (!node.isDir) {
      if (isRegularMarkdownNote(node.name) && !isPersonPath(node.path, peopleFolder)) {
        list.push({ name: node.name, path: node.path });
      }
    }
    if (node.children) {
      for (const child of node.children) {
        recurse(child);
      }
    }
  };

  recurse(root);
  return list;
}

export function collectWorkspaceFiles(
  root: FileNode | null,
  peopleFolder: string
): MentionFlatFile[] {
  if (!root) return [];
  const list: MentionFlatFile[] = [];

  const recurse = (node: FileNode) => {
    if (!node.isDir) {
      if (!isRegularMarkdownNote(node.name) && !isPersonPath(node.path, peopleFolder)) {
        list.push({ name: node.name, path: node.path });
      }
    }
    if (node.children) {
      for (const child of node.children) {
        recurse(child);
      }
    }
  };

  recurse(root);
  return list;
}

export function buildMentionItems(
  query: string,
  people: Person[],
  notes: MentionFlatNote[],
  files: MentionFlatFile[] = []
): MentionItem[] {
  const trimmed = query.trim();
  const items: MentionItem[] = [];

  // 1. People section first
  let matchedPeople: Person[];
  if (!trimmed) {
    matchedPeople = people.slice(0, 8);
  } else {
    const peopleFuse = new Fuse(people, {
      keys: [
        { name: 'name', weight: 0.45 },
        { name: 'aliases', weight: 0.25 },
        { name: 'role', weight: 0.12 },
        { name: 'org', weight: 0.1 },
        { name: 'tags', weight: 0.05 },
        { name: 'email', weight: 0.03 },
      ],
      threshold: 0.4,
      ignoreLocation: true,
    });
    matchedPeople = peopleFuse
      .search(trimmed)
      .map((r) => r.item)
      .slice(0, 8);
  }
  for (const person of matchedPeople) {
    items.push({ kind: 'person', person });
  }

  // 2. Workspace notes below
  let matchedNotes: MentionFlatNote[];
  if (!trimmed) {
    matchedNotes = notes.slice(0, 6);
  } else {
    const notesFuse = new Fuse(notes, {
      keys: ['name', 'path'],
      threshold: 0.4,
      ignoreLocation: true,
    });
    matchedNotes = notesFuse
      .search(trimmed)
      .map((r) => r.item)
      .slice(0, 6);
  }
  for (const note of matchedNotes) {
    items.push({ kind: 'note', note });
  }

  // 3. Non-Markdown workspace files (.html, .pdf, .xlsx, diagrams, etc.)
  let matchedFiles: MentionFlatFile[];
  if (!trimmed) {
    matchedFiles = files.slice(0, 4);
  } else {
    const filesFuse = new Fuse(files, {
      keys: ['name', 'path'],
      threshold: 0.4,
      ignoreLocation: true,
    });
    matchedFiles = filesFuse
      .search(trimmed)
      .map((r) => r.item)
      .slice(0, 8);
  }
  for (const file of matchedFiles) {
    items.push({ kind: 'file', file });
  }

  // 4. Quick-create person action when query is non-empty and not an exact name match
  if (trimmed.length > 0) {
    const exactExists = people.some(
      (p) => p.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (!exactExists) {
      items.push({ kind: 'create-person', name: trimmed });
    }
  }

  return items;
}

export interface MentionCoords {
  top: number;
  bottom: number;
  left: number;
}

interface MentionPopoverProps {
  isOpen: boolean;
  coords: MentionCoords | null;
  query: string;
  items: MentionItem[];
  selectedIndex: number;
  onSelectIndexChange: (index: number) => void;
  onSelectItem: (item: MentionItem) => void;
  onOpenFullCreatePerson: (name: string) => void;
  onClose: () => void;
}

export const MentionPopover: React.FC<MentionPopoverProps> = ({
  isOpen,
  coords,
  query,
  items,
  selectedIndex,
  onSelectIndexChange,
  onSelectItem,
  onOpenFullCreatePerson,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const activeItemRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    activeItemRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, selectedIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('mousedown', handleOutsideMouseDown);
    return () => window.removeEventListener('mousedown', handleOutsideMouseDown);
  }, [isOpen, onClose]);

  if (!isOpen || !coords) return null;

  const POPOVER_WIDTH = 336;
  const POPOVER_MAX_HEIGHT = 320;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;

  const clampedLeft = Math.max(12, Math.min(vw - POPOVER_WIDTH - 12, coords.left));
  const spaceBelow = vh - coords.bottom - 12;
  const placeAbove = spaceBelow < 220 && coords.top > 240;

  const style: React.CSSProperties = {
    position: 'fixed',
    left: `${clampedLeft}px`,
    width: `${POPOVER_WIDTH}px`,
    maxHeight: `${POPOVER_MAX_HEIGHT}px`,
    zIndex: 60,
    ...(placeAbove
      ? { bottom: `${Math.max(12, vh - coords.top + 6)}px` }
      : { top: `${Math.min(vh - 120, coords.bottom + 6)}px` }),
  };

  let firstPersonIdx = -1;
  let firstNoteIdx = -1;
  let firstFileIdx = -1;
  let firstCreateIdx = -1;
  items.forEach((item, idx) => {
    if (item.kind === 'person' && firstPersonIdx === -1) firstPersonIdx = idx;
    if (item.kind === 'note' && firstNoteIdx === -1) firstNoteIdx = idx;
    if (item.kind === 'file' && firstFileIdx === -1) firstFileIdx = idx;
    if (item.kind === 'create-person' && firstCreateIdx === -1) firstCreateIdx = idx;
  });

  return (
    <div
      ref={containerRef}
      style={style}
      onMouseDown={(e) => e.preventDefault()}
      className="bg-zinc-900 border border-zinc-700/90 rounded-xl shadow-2xl overflow-hidden flex flex-col select-none animate-in fade-in duration-75"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-zinc-800 bg-zinc-950/60 text-[10px] text-zinc-400">
        <span className="font-medium text-zinc-300 truncate">
          {query.trim() ? `Mention: @${query}` : 'Mention Person, Note or File'}
        </span>
        <span className="text-zinc-500 shrink-0 ml-2">↑↓ · Enter · Esc</span>
      </div>

      {/* Results List */}
      <div className="overflow-y-auto p-1 flex-1">
        {items.length === 0 ? (
          <div className="px-3 py-4 text-center text-xs text-zinc-500">
            Type a person&apos;s name to create a profile or search notes.
          </div>
        ) : (
          items.map((item, idx) => {
            const isSelected = idx === selectedIndex;

            if (item.kind === 'person') {
              const { person } = item;
              const avatarBg = getDeterministicColor(person.name);
              const subtitle = [person.role, person.org].filter(Boolean).join(' · ');

              return (
                <React.Fragment key={`person:${person.path}`}>
                  {idx === firstPersonIdx && (
                    <div className="px-2.5 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-400/90">
                      People
                    </div>
                  )}
                  <div
                    ref={isSelected ? activeItemRef : null}
                    onMouseEnter={() => onSelectIndexChange(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelectItem(item);
                    }}
                    className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-indigo-600/85 text-white'
                        : 'text-zinc-200 hover:bg-zinc-800/80'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: avatarBg }}
                      className="w-6 h-6 rounded-full text-[10px] font-bold text-white flex items-center justify-center shrink-0 shadow-sm"
                    >
                      {getPersonInitials(person.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium truncate">@{person.name}</div>
                      {subtitle && (
                        <div
                          className={`text-[10px] truncate ${
                            isSelected ? 'text-indigo-100/90' : 'text-zinc-400'
                          }`}
                        >
                          {subtitle}
                        </div>
                      )}
                    </div>
                    {person.openTaskCount > 0 && (
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 ${
                          isSelected
                            ? 'bg-white/20 text-white'
                            : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        }`}
                        title={`${person.openTaskCount} open task${person.openTaskCount === 1 ? '' : 's'}`}
                      >
                        <CheckSquare className="w-2.5 h-2.5" />
                        {person.openTaskCount}
                      </span>
                    )}
                  </div>
                </React.Fragment>
              );
            }

            if (item.kind === 'note') {
              const { note } = item;
              const displayName = note.name.replace(/\.(md|markdown)$/i, '');
              return (
                <React.Fragment key={`note:${note.path}`}>
                  {idx === firstNoteIdx && (
                    <div
                      className={`px-2.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-400/90 ${
                        firstPersonIdx !== -1 ? 'pt-2 mt-1 border-t border-zinc-800' : 'pt-1'
                      }`}
                    >
                      Notes
                    </div>
                  )}
                  <div
                    ref={isSelected ? activeItemRef : null}
                    onMouseEnter={() => onSelectIndexChange(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelectItem(item);
                    }}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer text-xs transition-colors ${
                      isSelected
                        ? 'bg-blue-600 text-white font-medium'
                        : 'text-zinc-300 hover:bg-zinc-800/80'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? 'text-white' : 'text-sky-400'
                        }`}
                      />
                      <span className="truncate">{displayName}</span>
                    </div>
                    <span
                      className={`text-[10px] truncate max-w-[130px] font-mono ${
                        isSelected ? 'text-blue-100' : 'text-zinc-500'
                      }`}
                    >
                      {note.path}
                    </span>
                  </div>
                </React.Fragment>
              );
            }

            if (item.kind === 'file') {
              const { file } = item;
              const lowerName = file.name.toLowerCase();
              const isHtml = lowerName.endsWith('.html') || lowerName.endsWith('.htm');
              const isMermaid = lowerName.endsWith('.mmd') || lowerName.endsWith('.mermaid');
              const isExcalidraw =
                lowerName.endsWith('.excalidraw') || lowerName.endsWith('.excalidraw.md');
              return (
                <React.Fragment key={`file:${file.path}`}>
                  {idx === firstFileIdx && (
                    <div
                      className={`px-2.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-400/90 ${
                        firstPersonIdx !== -1 || firstNoteIdx !== -1
                          ? 'pt-2 mt-1 border-t border-zinc-800'
                          : 'pt-1'
                      }`}
                    >
                      Files
                    </div>
                  )}
                  <div
                    ref={isSelected ? activeItemRef : null}
                    onMouseEnter={() => onSelectIndexChange(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelectItem(item);
                    }}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer text-xs transition-colors ${
                      isSelected
                        ? 'bg-emerald-600 text-white font-medium'
                        : 'text-zinc-300 hover:bg-zinc-800/80'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isHtml ? (
                        <Globe
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isSelected ? 'text-white' : 'text-amber-400'
                          }`}
                        />
                      ) : isMermaid ? (
                        <Workflow
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isSelected ? 'text-white' : 'text-purple-400'
                          }`}
                        />
                      ) : isExcalidraw ? (
                        <PenTool
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isSelected ? 'text-white' : 'text-indigo-400'
                          }`}
                        />
                      ) : (
                        <File
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isSelected ? 'text-white' : 'text-emerald-400'
                          }`}
                        />
                      )}
                      <span className="truncate">{file.name}</span>
                    </div>
                    <span
                      className={`text-[10px] truncate max-w-[130px] font-mono ${
                        isSelected ? 'text-emerald-100' : 'text-zinc-500'
                      }`}
                    >
                      {file.path}
                    </span>
                  </div>
                </React.Fragment>
              );
            }

            // create-person row
            return (
              <React.Fragment key={`create:${item.name}`}>
                {idx === firstCreateIdx && idx > 0 && (
                  <div className="my-1 border-t border-zinc-800" />
                )}
                <div
                  ref={isSelected ? activeItemRef : null}
                  onMouseEnter={() => onSelectIndexChange(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onSelectItem(item);
                  }}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer text-xs transition-colors ${
                    isSelected
                      ? 'bg-emerald-600/85 text-white font-medium'
                      : 'text-emerald-300 hover:bg-zinc-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <UserPlus className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      Create person &ldquo;{item.name}&rdquo;
                    </span>
                  </div>
                  <button
                    type="button"
                    title="Create with details (role, org, email)"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onOpenFullCreatePerson(item.name);
                    }}
                    className={`p-1 rounded transition-colors shrink-0 ${
                      isSelected
                        ? 'hover:bg-white/20 text-white'
                        : 'hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                  </button>
                </div>
              </React.Fragment>
            );
          })
        )}
      </div>
    </div>
  );
};
