import React, { useMemo, useState } from 'react';
import { ListTree, Search, X } from 'lucide-react';

export interface OutlineHeading {
  id: string;
  level: number; // 1..6
  text: string;
  /** ProseMirror document position (WYSIWYG mode) */
  pos?: number;
  /** 1-based line number (Raw Markdown mode) */
  line?: number;
}

/**
 * Extracts ATX headings (# ... ######) from raw Markdown text,
 * ignoring YAML frontmatter and fenced code blocks.
 */
export function extractMarkdownHeadings(markdown: string): OutlineHeading[] {
  const lines = markdown.split(/\r?\n/);
  const headings: OutlineHeading[] = [];
  let inFrontmatter = false;
  let inFence = false;
  let fenceChar = '';

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    // Skip YAML frontmatter at top of file
    if (i === 0 && trimmed === '---') {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (trimmed === '---' || trimmed === '...') {
        inFrontmatter = false;
      }
      continue;
    }

    // Track fenced code blocks (``` or ~~~)
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const ch = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
      } else if (ch === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      continue;
    }
    if (inFence) continue;

    const headingMatch = raw.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].trim();
      if (text) {
        headings.push({
          id: `raw-L${i + 1}-${headings.length}`,
          level,
          text,
          line: i + 1,
        });
      }
    }
  }

  return headings;
}

interface OutlineSidebarProps {
  headings: OutlineHeading[];
  activeHeadingId: string | null;
  onSelectHeading: (heading: OutlineHeading) => void;
  onClose: () => void;
  width?: number;
}

export const OutlineSidebar: React.FC<OutlineSidebarProps> = ({
  headings,
  activeHeadingId,
  onSelectHeading,
  onClose,
  width = 256,
}) => {
  const [filter, setFilter] = useState('');

  const minLevel = useMemo(() => {
    if (headings.length === 0) return 1;
    return Math.min(...headings.map((h) => h.level));
  }, [headings]);

  const filteredHeadings = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return headings;
    return headings.filter((h) => h.text.toLowerCase().includes(q));
  }, [headings, filter]);

  return (
    <aside
      style={{ width: `${width}px` }}
      className="bg-workspace-bg border-l border-workspace-border flex flex-col h-full select-none shrink-0 overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-workspace-border shrink-0">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-workspace-muted">
          <ListTree className="w-3.5 h-3.5 text-blue-400" />
          <span>Outline</span>
          <span className="px-1.5 py-0 rounded-full bg-zinc-800 text-zinc-400 text-[10px] font-mono">
            {headings.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close Outline (Ctrl+Alt+O)"
          className="p-0.5 rounded text-zinc-500 hover:text-zinc-200 hover:bg-workspace-surface transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quick Filter */}
      <div className="p-2 border-b border-workspace-border shrink-0">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2 pointer-events-none" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter headings..."
            className="w-full bg-workspace-surface border border-workspace-border rounded pl-7 pr-6 py-1 text-xs text-workspace-text focus:outline-none focus:border-blue-500 placeholder:text-zinc-500"
          />
          {filter && (
            <button
              type="button"
              onClick={() => setFilter('')}
              title="Clear filter"
              className="absolute right-1.5 p-0.5 text-zinc-500 hover:text-zinc-200"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Heading List */}
      <div className="flex-1 overflow-y-auto py-1.5">
        {headings.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-zinc-500">
            No headings in this note yet.
          </div>
        ) : filteredHeadings.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-zinc-500">
            No headings match &ldquo;{filter}&rdquo;.
          </div>
        ) : (
          <nav className="space-y-0.5 px-1.5">
            {filteredHeadings.map((h) => {
              const isActive = h.id === activeHeadingId;
              const indent = Math.max(0, h.level - minLevel) * 12 + 8;

              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onSelectHeading(h)}
                  title={h.text}
                  style={{ paddingLeft: `${indent}px` }}
                  className={`w-full text-left pr-2 py-1 rounded text-xs truncate transition-colors border-l-2 ${
                    isActive
                      ? 'bg-blue-500/15 text-blue-300 border-blue-400 font-medium'
                      : h.level === 1
                      ? 'text-zinc-200 border-transparent hover:bg-workspace-surface/80 hover:text-white font-medium'
                      : h.level === 2
                      ? 'text-zinc-300 border-transparent hover:bg-workspace-surface/80 hover:text-white'
                      : 'text-zinc-400 border-transparent hover:bg-workspace-surface/80 hover:text-zinc-200'
                  }`}
                >
                  {h.text}
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </aside>
  );
};
