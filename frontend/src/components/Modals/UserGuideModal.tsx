import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  X,
  Search,
  FolderOpen,
  FileEdit,
  Link2,
  Workflow,
  FolderSearch,
  CalendarDays,
  Users,
  CheckSquare,
  GitBranch,
  Printer,
  Keyboard,
  Settings,
  Lightbulb,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  USER_GUIDE_SECTIONS,
  GuideSectionId,
  GuideQuickActionId,
  GuideItem,
  GuideSection,
} from '../../data/userGuide';

interface UserGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenShortcuts: () => void;
  onOpenSettings: () => void;
  onOpenWorkspace: () => void;
}

const SECTION_ICONS: Record<GuideSectionId, React.ReactNode> = {
  'getting-started': <FolderOpen className="w-3.5 h-3.5 shrink-0" />,
  'writing-markdown': <FileEdit className="w-3.5 h-3.5 shrink-0" />,
  'links-images-outline': <Link2 className="w-3.5 h-3.5 shrink-0" />,
  people: <Users className="w-3.5 h-3.5 shrink-0" />,
  tasks: <CheckSquare className="w-3.5 h-3.5 shrink-0" />,
  diagrams: <Workflow className="w-3.5 h-3.5 shrink-0" />,
  'explorer-search': <FolderSearch className="w-3.5 h-3.5 shrink-0" />,
  calendar: <CalendarDays className="w-3.5 h-3.5 shrink-0" />,
  'git-sync': <GitBranch className="w-3.5 h-3.5 shrink-0" />,
  'print-settings': <Printer className="w-3.5 h-3.5 shrink-0" />,
};

const KeyCombo: React.FC<{ keys: string[] }> = ({ keys }) => (
  <span className="inline-flex items-center gap-0.5">
    {keys.map((key, idx) => (
      <React.Fragment key={`${key}-${idx}`}>
        {idx > 0 && <span className="text-zinc-600 text-[10px]">+</span>}
        <kbd className="px-1.5 py-0.5 min-w-[20px] text-center rounded bg-zinc-950 border border-zinc-700/90 text-zinc-200 font-mono text-[10px] leading-tight">
          {key}
        </kbd>
      </React.Fragment>
    ))}
  </span>
);

function itemMatchesTokens(section: GuideSection, item: GuideItem, tokens: string[]): boolean {
  const haystack = [
    section.title,
    section.subtitle,
    item.title,
    item.summary,
    ...(item.steps ?? []),
    item.example?.label ?? '',
    item.example?.code ?? '',
    item.tip ?? '',
    ...(item.keywords ?? []),
    ...(item.shortcuts ?? []).flatMap((s) => [s.label, s.keys.join('+'), s.keys.join(' ')]),
  ]
    .join(' ')
    .toLowerCase();

  return tokens.every((tok) => haystack.includes(tok));
}

export const UserGuideModal: React.FC<UserGuideModalProps> = ({
  isOpen,
  onClose,
  onOpenShortcuts,
  onOpenSettings,
  onOpenWorkspace,
}) => {
  const [activeSectionId, setActiveSectionId] = useState<GuideSectionId>('getting-started');
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const contentScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveSectionId('getting-started');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (query.trim()) {
          setQuery('');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, query, onClose]);

  useEffect(() => {
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, [activeSectionId, query]);

  const trimmedQuery = query.trim().toLowerCase();
  const isSearching = trimmedQuery.length > 0;

  const searchMatches = useMemo(() => {
    if (!isSearching) return [];
    const tokens = trimmedQuery.split(/\s+/).filter(Boolean);
    const groups: Array<{ section: GuideSection; items: GuideItem[] }> = [];
    for (const section of USER_GUIDE_SECTIONS) {
      const matched = section.items.filter((item) => itemMatchesTokens(section, item, tokens));
      if (matched.length > 0) {
        groups.push({ section, items: matched });
      }
    }
    return groups;
  }, [isSearching, trimmedQuery]);

  if (!isOpen) return null;

  const activeIdx = USER_GUIDE_SECTIONS.findIndex((s) => s.id === activeSectionId);
  const activeSection = USER_GUIDE_SECTIONS[activeIdx] || USER_GUIDE_SECTIONS[0];
  const prevSection = activeIdx > 0 ? USER_GUIDE_SECTIONS[activeIdx - 1] : null;
  const nextSection =
    activeIdx >= 0 && activeIdx < USER_GUIDE_SECTIONS.length - 1
      ? USER_GUIDE_SECTIONS[activeIdx + 1]
      : null;

  const runQuickAction = (actionId: GuideQuickActionId) => {
    onClose();
    if (actionId === 'shortcuts') {
      onOpenShortcuts();
    } else if (actionId === 'settings') {
      onOpenSettings();
    } else if (actionId === 'workspace') {
      onOpenWorkspace();
    }
  };

  const renderItemCard = (item: GuideItem) => (
    <div
      key={item.id}
      className="rounded-xl bg-zinc-950/60 border border-zinc-800/90 p-4 space-y-3"
    >
      <div className="space-y-1">
        <h4 className="text-xs font-semibold text-zinc-100">{item.title}</h4>
        <p className="text-xs text-zinc-400 leading-relaxed">{item.summary}</p>
      </div>

      {item.steps && item.steps.length > 0 && (
        <ul className="space-y-1.5 text-xs text-zinc-300">
          {item.steps.map((step, i) => (
            <li key={i} className="flex items-start gap-2 leading-relaxed">
              <span className="w-4 h-4 rounded-full bg-zinc-800 border border-zinc-700 text-[10px] font-mono text-zinc-400 flex items-center justify-center shrink-0 mt-0.5">
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ul>
      )}

      {item.example && (
        <div className="rounded-lg bg-zinc-900 border border-zinc-800 overflow-hidden">
          <div className="px-3 py-1.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500 border-b border-zinc-800/80 bg-zinc-950/50">
            {item.example.label}
          </div>
          <pre className="p-3 text-[11px] font-mono text-zinc-200 overflow-x-auto leading-relaxed select-text">
            {item.example.code}
          </pre>
        </div>
      )}

      {item.shortcuts && item.shortcuts.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-0.5">
          {item.shortcuts.map((sc, i) => (
            <div
              key={i}
              className="inline-flex items-center gap-2 px-2 py-1 rounded-md bg-zinc-900 border border-zinc-800 text-[11px]"
            >
              <span className="text-zinc-400">{sc.label}</span>
              <KeyCombo keys={sc.keys} />
            </div>
          ))}
        </div>
      )}

      {item.tip && (
        <div className="flex items-start gap-2 p-2.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-[11px] text-blue-200/90 leading-relaxed">
          <Lightbulb className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" />
          <span>{item.tip}</span>
        </div>
      )}
    </div>
  );

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 z-50 select-none"
    >
      <div className="bg-zinc-900 border border-zinc-700 w-full max-w-3xl h-[84vh] max-h-[760px] rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-800 bg-zinc-950/60 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4 text-blue-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-zinc-100 truncate">
                How to Use AGY Markdown Editor
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Complete guide to workspaces, Markdown editing, diagrams, search, Git, and PDF export.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative w-44 sm:w-56">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search guide..."
                className="w-full bg-zinc-900 border border-zinc-700 rounded-lg pl-8 pr-6 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  title="Clear search"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 p-0.5 rounded cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              title="Close (Esc)"
              className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile / Narrow Window Section Pills */}
        {!isSearching && (
          <div className="flex sm:hidden items-center gap-1 px-3 py-2 border-b border-zinc-800 bg-zinc-950/40 overflow-x-auto shrink-0">
            {USER_GUIDE_SECTIONS.map((sec) => {
              const active = sec.id === activeSection.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSectionId(sec.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60 border border-transparent'
                  }`}
                >
                  {SECTION_ICONS[sec.id]}
                  <span>{sec.shortTitle}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Desktop Section Sidebar */}
          {!isSearching && (
            <nav className="hidden sm:flex flex-col w-48 shrink-0 bg-zinc-950/40 border-r border-zinc-800 p-2.5 gap-1 overflow-y-auto">
              {USER_GUIDE_SECTIONS.map((sec) => {
                const active = sec.id === activeSection.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setActiveSectionId(sec.id)}
                    className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60 border border-transparent'
                    }`}
                  >
                    {SECTION_ICONS[sec.id]}
                    <span className="truncate">{sec.shortTitle}</span>
                  </button>
                );
              })}
            </nav>
          )}

          {/* Main Guide Content */}
          <div ref={contentScrollRef} className="flex-1 overflow-y-auto p-5 space-y-4">
            {isSearching ? (
              searchMatches.length > 0 ? (
                <div className="space-y-5">
                  <div className="text-[11px] text-zinc-400">
                    Showing matches for{' '}
                    <span className="font-mono text-zinc-200">"{query.trim()}"</span>
                  </div>
                  {searchMatches.map(({ section, items }) => (
                    <div key={section.id} className="space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
                        {SECTION_ICONS[section.id]}
                        <span>{section.title}</span>
                      </div>
                      <div className="space-y-3">{items.map(renderItemCard)}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-16 text-center gap-2 text-zinc-500">
                  <Search className="w-8 h-8 text-zinc-700" />
                  <div className="text-xs font-medium text-zinc-300">
                    No guide topics match "{query.trim()}"
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="mt-1 px-3 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 transition-colors cursor-pointer"
                  >
                    Clear search
                  </button>
                </div>
              )
            ) : (
              <>
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-zinc-800/80">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-blue-400 mb-1">
                      {SECTION_ICONS[activeSection.id]}
                      <h3 className="text-sm font-semibold text-zinc-100">
                        {activeSection.title}
                      </h3>
                    </div>
                    <p className="text-xs text-zinc-400">{activeSection.subtitle}</p>
                  </div>

                  {activeSection.quickAction && (
                    <button
                      type="button"
                      onClick={() => runQuickAction(activeSection.quickAction!.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white border border-zinc-700 text-[11px] font-medium flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                    >
                      {activeSection.quickAction.id === 'settings' && (
                        <Settings className="w-3.5 h-3.5 text-blue-400" />
                      )}
                      {activeSection.quickAction.id === 'workspace' && (
                        <FolderOpen className="w-3.5 h-3.5 text-blue-400" />
                      )}
                      {activeSection.quickAction.id === 'shortcuts' && (
                        <Keyboard className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      <span>{activeSection.quickAction.label}</span>
                    </button>
                  )}
                </div>

                <div className="space-y-3">{activeSection.items.map(renderItemCard)}</div>

                {/* Prev / Next Section Navigation */}
                <div className="flex items-center justify-between pt-3 border-t border-zinc-800/80">
                  {prevSection ? (
                    <button
                      type="button"
                      onClick={() => setActiveSectionId(prevSection.id)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>{prevSection.shortTitle}</span>
                    </button>
                  ) : (
                    <span />
                  )}

                  {nextSection ? (
                    <button
                      type="button"
                      onClick={() => setActiveSectionId(nextSection.id)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-blue-400 hover:text-blue-300 hover:bg-blue-500/10 transition-colors cursor-pointer"
                    >
                      <span>Next: {nextSection.shortTitle}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-5 py-3 border-t border-zinc-800 bg-zinc-950/60 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => runQuickAction('shortcuts')}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white border border-zinc-700/80 text-[11px] font-medium transition-colors cursor-pointer"
            >
              <Keyboard className="w-3.5 h-3.5 text-amber-400" />
              <span>Keyboard Shortcuts</span>
              <kbd className="px-1 py-0.2 rounded bg-zinc-900 border border-zinc-700 text-[10px] font-mono text-zinc-400">
                F1
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => runQuickAction('settings')}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white border border-zinc-700/80 text-[11px] font-medium transition-colors cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-blue-400" />
              <span>Settings</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
