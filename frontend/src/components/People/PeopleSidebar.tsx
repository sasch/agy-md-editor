import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Search,
  Plus,
  RefreshCw,
  Network,
  ArrowLeft,
  FileText,
  Pencil,
  AtSign,
  Mail,
  CheckSquare,
  Square,
  MessageSquare,
  Link2,
  ChevronDown,
  ChevronRight,
  Loader2,
  X,
  Settings,
  Folder,
} from 'lucide-react';
import { PeopleIndex, Person, PersonDetail, PersonMention } from '../../types/people';
import { fetchPersonDetail, openURL } from '../../utils/api';
import {
  cleanMentionSnippet,
  getDeterministicColor,
  getPersonInitials,
} from '../../utils/peopleUtils';

type PeopleSort = 'mentions' | 'tasks' | 'name';
type InspectorTab = 'tasks' | 'mentions' | 'connections';

interface PeopleSidebarProps {
  hasWorkspace: boolean;
  onSetupWorkspace?: () => void;
  peopleIndex: PeopleIndex | null;
  peopleFolder: string;
  loading: boolean;
  refreshNonce: number;
  selectedPersonPath: string | null;
  hasActiveTab: boolean;
  onSelectPerson: (personPath: string | null) => void;
  onRefresh: () => void;
  onOpenCreatePerson: () => void;
  onOpenEditPerson: (person: Person) => void;
  onOpenGraph: (focusPersonPath?: string) => void;
  onOpenPeopleSettings: () => void;
  onOpenFile: (path: string, line?: number) => void;
  onInsertPersonMention: (person: Person) => void;
  onToggleTask: (notePath: string, lineNumber: number) => Promise<void>;
  onClose: () => void;
}

export const PeopleSidebar: React.FC<PeopleSidebarProps> = ({
  hasWorkspace,
  onSetupWorkspace,
  peopleIndex,
  peopleFolder,
  loading,
  refreshNonce,
  selectedPersonPath,
  hasActiveTab,
  onSelectPerson,
  onRefresh,
  onOpenCreatePerson,
  onOpenEditPerson,
  onOpenGraph,
  onOpenPeopleSettings,
  onOpenFile,
  onInsertPersonMention,
  onToggleTask,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [onlyOpenTasks, setOnlyOpenTasks] = useState(false);
  const [sortBy, setSortBy] = useState<PeopleSort>('mentions');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('tasks');
  const [showDoneTasks, setShowDoneTasks] = useState(false);
  const [detail, setDetail] = useState<PersonDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [expandedCoMention, setExpandedCoMention] = useState<string | null>(null);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedPersonPath || !hasWorkspace) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    fetchPersonDetail(peopleFolder, selectedPersonPath)
      .then((res) => {
        if (!cancelled) {
          setDetail(res);
          // Default to Tasks tab if open tasks exist, otherwise Mentions
          setInspectorTab((prev) => {
            if (prev === 'tasks' && res.tasks.length === 0 && res.mentions.length > 0) {
              return 'mentions';
            }
            return prev;
          });
        }
      })
      .catch((err) => {
        console.error('Failed to load person detail:', err);
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedPersonPath, peopleFolder, hasWorkspace, refreshNonce]);

  const people = peopleIndex?.people ?? [];

  const filteredPeople = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = people;
    if (onlyOpenTasks) {
      list = list.filter((p) => p.openTaskCount > 0);
    }
    if (q) {
      list = list.filter((p) => {
        if (p.name.toLowerCase().includes(q)) return true;
        if (p.role.toLowerCase().includes(q)) return true;
        if (p.org.toLowerCase().includes(q)) return true;
        if (p.email.toLowerCase().includes(q)) return true;
        if (p.aliases.some((a) => a.toLowerCase().includes(q))) return true;
        if (p.tags.some((t) => t.toLowerCase().includes(q))) return true;
        return false;
      });
    }

    const sorted = [...list];
    if (sortBy === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'tasks') {
      sorted.sort((a, b) => {
        if (b.openTaskCount !== a.openTaskCount) return b.openTaskCount - a.openTaskCount;
        if (b.mentionCount !== a.mentionCount) return b.mentionCount - a.mentionCount;
        return a.name.localeCompare(b.name);
      });
    } else {
      sorted.sort((a, b) => {
        if (b.mentionCount !== a.mentionCount) return b.mentionCount - a.mentionCount;
        if (b.openTaskCount !== a.openTaskCount) return b.openTaskCount - a.openTaskCount;
        return a.name.localeCompare(b.name);
      });
    }
    return sorted;
  }, [people, query, onlyOpenTasks, sortBy]);

  const groupedMentions = useMemo(() => {
    if (!detail) return [];
    const groups = new Map<
      string,
      { notePath: string; noteTitle: string; items: PersonMention[] }
    >();
    for (const m of detail.mentions) {
      let g = groups.get(m.notePath);
      if (!g) {
        g = { notePath: m.notePath, noteTitle: m.noteTitle, items: [] };
        groups.set(m.notePath, g);
      }
      g.items.push(m);
    }
    return Array.from(groups.values());
  }, [detail]);

  const visibleTasks = useMemo(() => {
    if (!detail) return [];
    return showDoneTasks ? detail.tasks : detail.tasks.filter((t) => !t.taskDone);
  }, [detail, showDoneTasks]);

  const handleToggleTaskClick = async (task: PersonMention) => {
    const key = `${task.notePath}:${task.lineNumber}`;
    if (togglingKey === key) return;
    setTogglingKey(key);
    try {
      await onToggleTask(task.notePath, task.lineNumber);
    } finally {
      setTogglingKey(null);
    }
  };

  return (
    <div className="flex flex-col h-full bg-workspace-bg border-r border-workspace-border select-none w-full">
      {/* Sidebar Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-workspace-border shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Users className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          <span className="text-xs font-semibold tracking-wider uppercase text-workspace-muted truncate">
            People
          </span>
          {people.length > 0 && (
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-zinc-800 text-zinc-400 font-mono">
              {people.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {hasWorkspace && (
            <>
              <button
                type="button"
                onClick={() => onOpenGraph(selectedPersonPath || undefined)}
                title="Open People Relationship Graph"
                className="p-1 rounded text-zinc-400 hover:text-indigo-300 hover:bg-workspace-surface transition-colors"
              >
                <Network className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onOpenCreatePerson}
                title="Add New Person"
                className="p-1 rounded text-zinc-400 hover:text-emerald-300 hover:bg-workspace-surface transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onRefresh}
                title="Refresh People Index"
                className="p-1 rounded text-zinc-400 hover:text-zinc-200 hover:bg-workspace-surface transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onOpenPeopleSettings}
                title={`People Settings (folder: ${peopleFolder}/)`}
                className="p-1 rounded text-zinc-400 hover:text-zinc-200 hover:bg-workspace-surface transition-colors"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close Sidebar"
            className="p-1 rounded text-zinc-500 hover:text-zinc-300 hover:bg-workspace-surface transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!hasWorkspace ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-5 gap-3">
          <Users className="w-8 h-8 text-zinc-600 stroke-[1.4]" />
          <div className="space-y-1">
            <div className="text-xs font-medium text-zinc-300">No Workspace Open</div>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Open a workspace folder to manage people profiles, @-mentions, tasks, and connections.
            </p>
          </div>
          {onSetupWorkspace && (
            <button
              type="button"
              onClick={onSetupWorkspace}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Set Up Workspace
            </button>
          )}
        </div>
      ) : selectedPersonPath ? (
        /* ================= Person Inspector View ================= */
        <div className="flex-1 flex flex-col min-h-0">
          {/* Inspector Top Action Bar */}
          <div className="flex items-center justify-between gap-1 px-2.5 py-2 border-b border-workspace-border bg-workspace-surface/30 shrink-0">
            <button
              type="button"
              onClick={() => onSelectPerson(null)}
              className="inline-flex items-center gap-1 px-1.5 py-1 rounded text-[11px] text-zinc-300 hover:text-white hover:bg-workspace-surface transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All</span>
            </button>

            {detail && (
              <div className="flex items-center gap-1">
                {hasActiveTab && (
                  <button
                    type="button"
                    onClick={() => onInsertPersonMention(detail.person)}
                    title={`Insert @${detail.person.name} into active note`}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-500/25 transition-colors"
                  >
                    <AtSign className="w-3 h-3" />
                    <span>Insert</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenEditPerson(detail.person)}
                  title="Edit Person Metadata"
                  className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-workspace-surface transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenFile(detail.person.path)}
                  title={`Open ${detail.person.path}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-zinc-300 hover:text-white bg-workspace-surface hover:bg-zinc-700/80 transition-colors"
                >
                  <FileText className="w-3 h-3 text-sky-400" />
                  <span>Note</span>
                </button>
              </div>
            )}
          </div>

          {detailLoading && !detail ? (
            <div className="flex-1 flex items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
              <span>Loading profile...</span>
            </div>
          ) : !detail ? (
            <div className="flex-1 flex flex-col items-center justify-center p-5 text-center gap-2">
              <p className="text-xs text-zinc-400">Person profile not found.</p>
              <button
                type="button"
                onClick={() => onSelectPerson(null)}
                className="text-xs text-indigo-400 hover:text-indigo-300"
              >
                Back to People list
              </button>
            </div>
          ) : (
            <>
              {/* Profile Summary Card */}
              <div className="p-3 border-b border-workspace-border space-y-2 shrink-0">
                <div className="flex items-start gap-2.5">
                  <span
                    style={{ backgroundColor: getDeterministicColor(detail.person.name) }}
                    className="w-9 h-9 rounded-full text-xs font-bold text-white flex items-center justify-center shrink-0 shadow"
                  >
                    {getPersonInitials(detail.person.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-zinc-100 truncate">
                      {detail.person.name}
                    </div>
                    {(detail.person.role || detail.person.org) && (
                      <div className="text-[11px] text-zinc-400 truncate">
                        {[detail.person.role, detail.person.org].filter(Boolean).join(' · ')}
                      </div>
                    )}
                    {detail.person.email && (
                      <button
                        type="button"
                        onClick={() => openURL(`mailto:${detail.person.email}`)}
                        className="mt-1 inline-flex items-center gap-1 text-[10px] font-mono text-sky-400 hover:text-sky-300 truncate max-w-full"
                      >
                        <Mail className="w-3 h-3 shrink-0" />
                        <span className="truncate">{detail.person.email}</span>
                      </button>
                    )}
                  </div>
                </div>

                {(detail.person.aliases.length > 0 || detail.person.tags.length > 0) && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {detail.person.aliases.map((alias) => (
                      <span
                        key={`alias-${alias}`}
                        className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[10px] border border-zinc-700/70"
                      >
                        aka {alias}
                      </span>
                    ))}
                    {detail.person.tags.map((tag) => (
                      <span
                        key={`tag-${tag}`}
                        className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 text-[10px] border border-indigo-500/25"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Inspector Sub-Tabs */}
              <div className="grid grid-cols-3 border-b border-workspace-border text-[11px] shrink-0">
                <button
                  type="button"
                  onClick={() => setInspectorTab('tasks')}
                  className={`py-2 font-medium border-b-2 transition-colors flex items-center justify-center gap-1 ${
                    inspectorTab === 'tasks'
                      ? 'border-amber-400 text-amber-300 bg-amber-500/5'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span>Tasks</span>
                  <span className="text-[10px] opacity-80">
                    ({detail.person.openTaskCount})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorTab('mentions')}
                  className={`py-2 font-medium border-b-2 transition-colors flex items-center justify-center gap-1 ${
                    inspectorTab === 'mentions'
                      ? 'border-indigo-400 text-indigo-300 bg-indigo-500/5'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span>Mentions</span>
                  <span className="text-[10px] opacity-80">
                    ({detail.mentions.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorTab('connections')}
                  className={`py-2 font-medium border-b-2 transition-colors flex items-center justify-center gap-1 ${
                    inspectorTab === 'connections'
                      ? 'border-emerald-400 text-emerald-300 bg-emerald-500/5'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span>Links</span>
                  <span className="text-[10px] opacity-80">
                    ({detail.coMentions.length})
                  </span>
                </button>
              </div>

              {/* Sub-Tab Body */}
              <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
                {inspectorTab === 'tasks' && (
                  <>
                    {detail.tasks.length > 0 && (
                      <div className="flex items-center justify-between text-[10px] text-zinc-400 px-0.5 pb-1">
                        <span>
                          {detail.person.openTaskCount} open · {detail.person.doneTaskCount} done
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowDoneTasks((v) => !v)}
                          className="text-indigo-400 hover:text-indigo-300"
                        >
                          {showDoneTasks ? 'Hide completed' : 'Show completed'}
                        </button>
                      </div>
                    )}

                    {visibleTasks.length === 0 ? (
                      <div className="p-4 text-center text-[11px] text-zinc-500 space-y-1">
                        <CheckSquare className="w-5 h-5 mx-auto text-zinc-600" />
                        <p>
                          {detail.tasks.length === 0
                            ? `No action items mention @${detail.person.name} yet.`
                            : 'All tasks mentioning this person are completed.'}
                        </p>
                      </div>
                    ) : (
                      visibleTasks.map((task) => {
                        const key = `${task.notePath}:${task.lineNumber}`;
                        const busy = togglingKey === key;
                        return (
                          <div
                            key={key}
                            className="p-2 rounded-lg bg-workspace-surface/50 border border-workspace-border hover:border-zinc-700 transition-colors"
                          >
                            <div className="flex items-start gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleTaskClick(task)}
                                title={task.taskDone ? 'Mark as open' : 'Mark as done'}
                                className="mt-0.5 text-zinc-400 hover:text-amber-300 shrink-0 disabled:opacity-50"
                              >
                                {task.taskDone ? (
                                  <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Square className="w-3.5 h-3.5 text-amber-400" />
                                )}
                              </button>
                              <div
                                onClick={() => onOpenFile(task.notePath, task.lineNumber)}
                                className="min-w-0 flex-1 cursor-pointer"
                              >
                                <div
                                  className={`text-xs leading-snug break-words ${
                                    task.taskDone
                                      ? 'line-through text-zinc-500'
                                      : 'text-zinc-200 hover:text-white'
                                  }`}
                                >
                                  {cleanMentionSnippet(task.lineText)}
                                </div>
                                <div className="mt-1 flex items-center gap-1.5 text-[10px] text-zinc-500 truncate">
                                  <FileText className="w-2.5 h-2.5 shrink-0 text-sky-400/80" />
                                  <span className="truncate">{task.noteTitle}</span>
                                  {task.section && (
                                    <span className="truncate text-zinc-600">
                                      · {task.section}
                                    </span>
                                  )}
                                  <span className="font-mono text-zinc-600 shrink-0">
                                    :{task.lineNumber}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </>
                )}

                {inspectorTab === 'mentions' && (
                  <>
                    {groupedMentions.length === 0 ? (
                      <div className="p-4 text-center text-[11px] text-zinc-500 space-y-1">
                        <MessageSquare className="w-5 h-5 mx-auto text-zinc-600" />
                        <p>
                          No notes mention <span className="text-zinc-300">@{detail.person.name}</span> yet.
                          Type <code className="text-indigo-300">@</code> in any note to link them.
                        </p>
                      </div>
                    ) : (
                      groupedMentions.map((group) => (
                        <div
                          key={group.notePath}
                          className="rounded-lg border border-workspace-border bg-workspace-surface/40 overflow-hidden"
                        >
                          <div
                            onClick={() => onOpenFile(group.notePath)}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-workspace-surface/70 border-b border-workspace-border cursor-pointer hover:bg-workspace-surface"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <FileText className="w-3 h-3 text-sky-400 shrink-0" />
                              <span className="text-[11px] font-medium text-zinc-200 truncate">
                                {group.noteTitle}
                              </span>
                            </div>
                            <span className="text-[10px] text-zinc-500 font-mono shrink-0">
                              {group.items.length}
                            </span>
                          </div>
                          <div className="divide-y divide-workspace-border/50">
                            {group.items.map((m) => (
                              <div
                                key={`${m.notePath}:${m.lineNumber}`}
                                onClick={() => onOpenFile(m.notePath, m.lineNumber)}
                                className="px-2.5 py-1.5 cursor-pointer hover:bg-workspace-surface/70 transition-colors"
                              >
                                {m.section && (
                                  <div className="text-[10px] text-zinc-500 truncate mb-0.5">
                                    § {m.section}
                                  </div>
                                )}
                                <div className="text-[11px] text-zinc-300 leading-snug break-words">
                                  <span className="font-mono text-[10px] text-zinc-500 mr-1.5">
                                    L{m.lineNumber}
                                  </span>
                                  {cleanMentionSnippet(m.lineText)}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))
                    )}
                  </>
                )}

                {inspectorTab === 'connections' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenGraph(detail.person.path)}
                      className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-[11px] font-medium transition-colors"
                    >
                      <Network className="w-3.5 h-3.5" />
                      <span>Open in Relationship Graph</span>
                    </button>

                    {detail.coMentions.length === 0 ? (
                      <div className="p-4 text-center text-[11px] text-zinc-500 space-y-1">
                        <Link2 className="w-5 h-5 mx-auto text-zinc-600" />
                        <p>
                          No co-mentions yet. Mention two people in the same note (or in each
                          other&apos;s profiles) to connect them.
                        </p>
                      </div>
                    ) : (
                      detail.coMentions.map((co) => {
                        const isExpanded = expandedCoMention === co.personPath;
                        return (
                          <div
                            key={co.personPath}
                            className="rounded-lg border border-workspace-border bg-workspace-surface/40 overflow-hidden"
                          >
                            <div className="flex items-center gap-2 px-2.5 py-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCoMention(isExpanded ? null : co.personPath)
                                }
                                className="text-zinc-500 hover:text-zinc-200 shrink-0"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <span
                                style={{ backgroundColor: getDeterministicColor(co.personName) }}
                                className="w-6 h-6 rounded-full text-[10px] font-bold text-white flex items-center justify-center shrink-0"
                              >
                                {getPersonInitials(co.personName)}
                              </span>
                              <div
                                onClick={() => onSelectPerson(co.personPath)}
                                className="min-w-0 flex-1 cursor-pointer"
                              >
                                <div className="text-xs font-medium text-zinc-200 hover:text-indigo-300 truncate">
                                  {co.personName}
                                </div>
                                {(co.role || co.org) && (
                                  <div className="text-[10px] text-zinc-500 truncate">
                                    {[co.role, co.org].filter(Boolean).join(' · ')}
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCoMention(isExpanded ? null : co.personPath)
                                }
                                className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-mono shrink-0"
                                title="Shared notes"
                              >
                                {co.weight} {co.weight === 1 ? 'note' : 'notes'}
                              </button>
                            </div>
                            {isExpanded && (
                              <div className="border-t border-workspace-border/70 bg-workspace-bg/50 px-2.5 py-1.5 space-y-1">
                                {co.sharedNotes.map((notePath) => (
                                  <div
                                    key={notePath}
                                    onClick={() => onOpenFile(notePath)}
                                    className="flex items-center gap-1.5 text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer truncate py-0.5"
                                  >
                                    <FileText className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{notePath}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        /* ================= Directory View ================= */
        <div className="flex-1 flex flex-col min-h-0">
          {/* Search & Filters */}
          <div className="p-2.5 border-b border-workspace-border space-y-2 shrink-0">
            <div className="relative">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by name, role, org, tag..."
                className="w-full bg-workspace-surface border border-workspace-border rounded-lg pl-7 pr-6 py-1.5 text-xs text-workspace-text placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
              />
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2 top-2" />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-1.5 top-1.5 p-0.5 text-zinc-500 hover:text-zinc-300"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={() => setOnlyOpenTasks((v) => !v)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors ${
                  onlyOpenTasks
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-workspace-surface text-zinc-400 border-workspace-border hover:text-zinc-200'
                }`}
              >
                Open Tasks ({peopleIndex?.totalOpenTasks ?? 0})
              </button>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as PeopleSort)}
                className="bg-workspace-surface border border-workspace-border rounded-md px-1.5 py-0.5 text-[10px] text-zinc-300 focus:outline-none focus:border-indigo-500"
              >
                <option value="mentions">Most Mentioned</option>
                <option value="tasks">Most Open Tasks</option>
                <option value="name">Name A–Z</option>
              </select>
            </div>

            <button
              type="button"
              onClick={onOpenPeopleSettings}
              title="Change People folder for this workspace"
              className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-workspace-surface/50 hover:bg-workspace-surface border border-workspace-border/70 text-[10px] text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <Folder className="w-3 h-3 text-indigo-400 shrink-0" />
                <span className="font-mono truncate">{peopleFolder}/</span>
              </span>
              <span className="text-indigo-400 shrink-0">Change</span>
            </button>
          </div>

          {/* People List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {people.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center p-5 gap-3 mt-4">
                <Users className="w-8 h-8 text-zinc-600 stroke-[1.4]" />
                <div className="space-y-1">
                  <div className="text-xs font-medium text-zinc-300">No People Yet</div>
                  <p className="text-[11px] text-zinc-500 leading-relaxed">
                    Profiles are stored as Markdown notes in{' '}
                    <code className="text-zinc-300">{peopleFolder}/</code>. Type{' '}
                    <code className="text-indigo-300">@</code> in any note to link or create people.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenCreatePerson}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create First Person</span>
                </button>
              </div>
            ) : filteredPeople.length === 0 ? (
              <div className="p-4 text-center text-xs text-zinc-500">
                No people match your filter.
              </div>
            ) : (
              filteredPeople.map((person) => {
                const subtitle = [person.role, person.org].filter(Boolean).join(' · ');
                return (
                  <div
                    key={person.path}
                    onClick={() => onSelectPerson(person.path)}
                    className="group flex items-center gap-2.5 px-2 py-2 rounded-lg cursor-pointer hover:bg-workspace-surface transition-colors border border-transparent hover:border-workspace-border"
                  >
                    <span
                      style={{ backgroundColor: getDeterministicColor(person.name) }}
                      className="w-7 h-7 rounded-full text-[10px] font-bold text-white flex items-center justify-center shrink-0 shadow-sm"
                    >
                      {getPersonInitials(person.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-zinc-200 group-hover:text-white truncate">
                        {person.name}
                      </div>
                      {subtitle && (
                        <div className="text-[10px] text-zinc-500 truncate">{subtitle}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {person.openTaskCount > 0 && (
                        <span
                          title={`${person.openTaskCount} open task${person.openTaskCount === 1 ? '' : 's'}`}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-mono"
                        >
                          <CheckSquare className="w-2.5 h-2.5" />
                          {person.openTaskCount}
                        </span>
                      )}
                      <span
                        title={`${person.mentionCount} mention${person.mentionCount === 1 ? '' : 's'} in ${person.noteCount} note${person.noteCount === 1 ? '' : 's'}`}
                        className="px-1.5 py-0.5 rounded bg-zinc-800/90 text-zinc-400 text-[10px] font-mono"
                      >
                        {person.mentionCount}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer Quick Graph CTA */}
          {people.length >= 2 && (
            <div className="p-2 border-t border-workspace-border shrink-0">
              <button
                type="button"
                onClick={() => onOpenGraph()}
                className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-workspace-surface hover:bg-zinc-800 border border-workspace-border text-xs text-zinc-300 hover:text-indigo-300 transition-colors"
              >
                <Network className="w-3.5 h-3.5 text-indigo-400" />
                <span>Relationship Graph ({peopleIndex?.edges.length ?? 0} links)</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
