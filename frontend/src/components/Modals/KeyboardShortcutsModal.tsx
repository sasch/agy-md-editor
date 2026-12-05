import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Search, X } from 'lucide-react';
import {
  KEYBOARD_SHORTCUTS,
  SHORTCUT_CATEGORIES,
  ShortcutCategory,
  ShortcutScope,
} from '../../data/shortcuts';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SCOPE_BADGE_CLASS: Record<ShortcutScope, string> = {
  Global: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  WYSIWYG: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  'WYSIWYG & Raw': 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  'Raw Mode': 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Explorer: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  Modals: 'bg-zinc-700/40 text-zinc-300 border-zinc-600/50',
};

const KeyCombo: React.FC<{ keys: string[] }> = ({ keys }) => (
  <span className="inline-flex items-center gap-1 flex-wrap justify-end">
    {keys.map((key, idx) => (
      <React.Fragment key={`${key}-${idx}`}>
        {idx > 0 && <span className="text-zinc-600 text-[10px]">+</span>}
        <kbd className="px-1.5 py-0.5 min-w-[22px] text-center rounded bg-zinc-950 border border-zinc-700/90 text-zinc-200 font-mono text-[11px] leading-tight shadow-sm">
          {key}
        </kbd>
      </React.Fragment>
    ))}
  </span>
);

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ShortcutCategory | 'All'>('All');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelectedCategory('All');
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  const filteredShortcuts = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const tokens = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];

    return KEYBOARD_SHORTCUTS.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) {
        return false;
      }
      if (tokens.length === 0) return true;

      const keyCombo = item.keys.join('+').toLowerCase();
      const altCombo = item.altKeys ? item.altKeys.join('+').toLowerCase() : '';
      const haystack = [
        item.action,
        item.description,
        item.category,
        item.scope,
        keyCombo,
        item.keys.join(' '),
        altCombo,
        item.altKeys ? item.altKeys.join(' ') : '',
        ...(item.keywords ?? []),
      ]
        .join(' ')
        .toLowerCase();

      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [query, selectedCategory]);

  const groupedShortcuts = useMemo(() => {
    const groups: Array<{ category: ShortcutCategory; items: typeof filteredShortcuts }> = [];
    for (const cat of SHORTCUT_CATEGORIES) {
      const items = filteredShortcuts.filter((s) => s.category === cat);
      if (items.length > 0) {
        groups.push({ category: cat, items });
      }
    }
    return groups;
  }, [filteredShortcuts]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in duration-100"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="bg-zinc-900 border border-zinc-700 w-full max-w-2xl max-h-[85vh] rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-950/40 shrink-0">
          <div className="flex items-center gap-2.5">
            <Keyboard className="w-5 h-5 text-blue-400" />
            <div>
              <h2 className="text-base font-bold text-white leading-tight">Keyboard Shortcuts</h2>
              <p className="text-[11px] text-zinc-400">
                Search by action, key combination (e.g. Ctrl+Shift+8), or category
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Close (Esc)"
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Category Filters */}
        <div className="px-6 py-3 border-b border-zinc-800 bg-zinc-950/30 space-y-2.5 shrink-0">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search shortcuts (e.g., bullet, checklist, Ctrl+Shift+7, save, fold)..."
              className="w-full bg-zinc-950 border border-zinc-700/80 focus:border-blue-500 rounded-lg pl-9 pr-20 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
            />
            <div className="absolute right-2.5 flex items-center gap-1.5">
              <span className="text-[10px] font-mono text-zinc-500">
                {filteredShortcuts.length} / {KEYBOARD_SHORTCUTS.length}
              </span>
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    searchInputRef.current?.focus();
                  }}
                  title="Clear search"
                  className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(['All', ...SHORTCUT_CATEGORIES] as const).map((cat) => {
              const isActive = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors border ${
                    isActive
                      ? 'bg-blue-600/20 text-blue-300 border-blue-500/40'
                      : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:border-zinc-700'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Shortcuts List */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {groupedShortcuts.length === 0 ? (
            <div className="py-12 text-center text-zinc-500 text-xs space-y-2">
              <Search className="w-8 h-8 mx-auto text-zinc-700" />
              <p className="text-zinc-300 font-medium">No matching shortcuts found</p>
              <p>Try another keyword or clear the search filter.</p>
            </div>
          ) : (
            groupedShortcuts.map(({ category, items }) => (
              <div key={category} className="space-y-1.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 px-1">
                  {category}
                </h3>
                <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/40 divide-y divide-zinc-800/70 overflow-hidden">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-4 hover:bg-zinc-800/35 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-medium text-zinc-100">{item.action}</span>
                          <span
                            className={`px-1.5 py-0.2 rounded text-[10px] font-mono border ${
                              SCOPE_BADGE_CLASS[item.scope]
                            }`}
                          >
                            {item.scope}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                          {item.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <KeyCombo keys={item.keys} />
                        {item.altKeys && (
                          <>
                            <span className="text-[10px] text-zinc-500 px-0.5">or</span>
                            <KeyCombo keys={item.altKeys} />
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-zinc-950/60 border-t border-zinc-800 flex items-center justify-between text-[11px] text-zinc-400 shrink-0">
          <span>
            Tip: On macOS, use <kbd className="px-1 py-0.5 rounded bg-zinc-900 border border-zinc-700 font-mono text-[10px] text-zinc-300">Cmd</kbd> in place of <kbd className="px-1 py-0.5 rounded bg-zinc-900 border border-zinc-700 font-mono text-[10px] text-zinc-300">Ctrl</kbd>.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium rounded-lg transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
