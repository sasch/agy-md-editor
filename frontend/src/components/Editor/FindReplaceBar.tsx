import React, { useEffect, useRef } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  X,
  Replace,
  ReplaceAll,
} from 'lucide-react';

interface FindReplaceBarProps {
  isOpen: boolean;
  showReplace: boolean;
  query: string;
  replaceText: string;
  caseSensitive: boolean;
  matchCount: number;
  activeMatchIndex: number;
  focusTrigger: number;
  onQueryChange: (q: string) => void;
  onReplaceTextChange: (r: string) => void;
  onToggleReplace: () => void;
  onToggleCaseSensitive: () => void;
  onNext: () => void;
  onPrev: () => void;
  onReplaceCurrent: () => void;
  onReplaceAll: () => void;
  onClose: () => void;
}

export const FindReplaceBar: React.FC<FindReplaceBarProps> = ({
  isOpen,
  showReplace,
  query,
  replaceText,
  caseSensitive,
  matchCount,
  activeMatchIndex,
  focusTrigger,
  onQueryChange,
  onReplaceTextChange,
  onToggleReplace,
  onToggleCaseSensitive,
  onNext,
  onPrev,
  onReplaceCurrent,
  onReplaceAll,
  onClose,
}) => {
  const findInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        findInputRef.current?.focus();
        findInputRef.current?.select();
      }, 0);
    }
  }, [isOpen, focusTrigger]);

  if (!isOpen) return null;

  return (
    <div
      className="absolute top-2 right-4 z-30 bg-zinc-900/95 backdrop-blur-md border border-zinc-700/90 rounded-xl shadow-2xl p-2 flex flex-col gap-1.5 text-xs select-none"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
    >
      {/* Find Row */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleReplace}
          title={showReplace ? 'Hide Replace' : 'Show Replace (Ctrl+H)'}
          className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
        >
          {showReplace ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
        </button>

        <div className="relative flex items-center">
          <input
            ref={findInputRef}
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (e.shiftKey) {
                  onPrev();
                } else {
                  onNext();
                }
              }
            }}
            placeholder="Find in file..."
            className="w-52 bg-zinc-950 border border-zinc-700/80 focus:border-blue-500 rounded-md pl-2.5 pr-8 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onToggleCaseSensitive}
            title="Match Case"
            className={`absolute right-1 px-1 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors ${
              caseSensitive
                ? 'bg-blue-600/30 text-blue-300 border border-blue-500/40'
                : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800'
            }`}
          >
            Aa
          </button>
        </div>

        <span className="min-w-[56px] text-center text-[11px] font-mono text-zinc-400 px-1">
          {!query ? '' : matchCount > 0 ? `${activeMatchIndex + 1} / ${matchCount}` : '0 / 0'}
        </span>

        <button
          type="button"
          onClick={onPrev}
          disabled={matchCount === 0}
          title="Previous Match (Shift+Enter)"
          className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 disabled:opacity-35 transition-colors"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={matchCount === 0}
          title="Next Match (Enter)"
          className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 disabled:opacity-35 transition-colors"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onClose}
          title="Close (Esc)"
          className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Replace Row */}
      {showReplace && (
        <div className="flex items-center gap-1 pl-6">
          <input
            type="text"
            value={replaceText}
            onChange={(e) => onReplaceTextChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onReplaceCurrent();
              }
            }}
            placeholder="Replace with..."
            className="w-52 bg-zinc-950 border border-zinc-700/80 focus:border-blue-500 rounded-md px-2.5 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />

          <button
            type="button"
            onClick={onReplaceCurrent}
            disabled={matchCount === 0}
            title="Replace Current Match (Enter)"
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 disabled:opacity-35 transition-colors"
          >
            <Replace className="w-3.5 h-3.5 text-blue-400" />
            <span>Replace</span>
          </button>

          <button
            type="button"
            onClick={onReplaceAll}
            disabled={matchCount === 0}
            title="Replace All Matches"
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 disabled:opacity-35 transition-colors"
          >
            <ReplaceAll className="w-3.5 h-3.5 text-emerald-400" />
            <span>All</span>
          </button>
        </div>
      )}
    </div>
  );
};
