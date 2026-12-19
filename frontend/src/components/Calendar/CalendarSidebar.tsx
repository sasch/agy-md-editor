import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Settings,
  X,
  Search,
  FilePlus,
  FileCheck,
  FileText,
  ArrowDownToLine,
  Copy,
  Check,
  Video,
  MapPin,
  Users,
  User,
  Repeat,
  AlertTriangle,
  Plus,
  CheckCircle2,
  HelpCircle,
  Clock,
  XCircle,
  ExternalLink,
  CheckSquare,
  Square,
  Calendar,
  Flag,
  AlertCircle,
} from 'lucide-react';
import {
  CalendarEvent,
  CalendarSource,
  CalendarTimeFormat,
  CalendarWeekStart,
  DatedCalendarNote,
  FeedStatus,
} from '../../types/calendar';
import { TaskItem } from '../../types/tasks';
import { FileNode } from '../../types/workspace';
import {
  CALENDAR_TASKS_COLOR,
  DATED_NOTES_COLOR,
  DEFAULT_CALENDAR_NOTE_DATE_FORMAT,
  addDaysToDateKey,
  buildEventNotePath,
  buildMonthGrid,
  doesPathExistInTree,
  eventOccursOnDate,
  extractDatedNotesFromTree,
  findDayFocusEvent,
  formatEventTimeRange,
  formatLocalDateKey,
  formatResponseStatusLabel,
  getWeekdayLabels,
  isTitledCalendarEvent,
  parseDateKey,
  sortAttendeesByParticipation,
} from '../../utils/calendarTemplates';
import {
  PRIORITY_META,
  formatDueDateLabel,
  getOverdueOpenTasks,
  sortCalendarDayTasks,
} from '../../utils/tasksUtils';
import { DueDatePickerPopover } from '../Tasks/DueDatePickerPopover';

interface CalendarSidebarProps {
  sources: CalendarSource[];
  events: CalendarEvent[];
  statuses: FeedStatus[];
  isSyncing: boolean;
  lastSyncedAt: string;
  weekStartsOn: CalendarWeekStart;
  timeFormat: CalendarTimeFormat;
  showDeclinedEvents?: boolean;
  showDatedNotes?: boolean;
  showTasks?: boolean;
  tasks?: TaskItem[];
  noteDateFormat?: string;
  noteFolder: string;
  filenamePattern: string;
  workspaceTree: FileNode | null;
  activeFilePath?: string;
  hasActiveMarkdownTab: boolean;
  onRefresh: () => void;
  onToggleSource: (sourceId: string) => void;
  onToggleDatedNotes?: () => void;
  onToggleShowTasks?: () => void;
  onToggleTask?: (notePath: string, lineNumber: number) => Promise<void>;
  onUpdateTaskDueDate?: (notePath: string, lineNumber: number, dueDate: string) => Promise<void>;
  onOpenFile?: (path: string, line?: number) => void;
  onOpenCalendarSettings: () => void;
  onCreateOrOpenNote: (event: CalendarEvent) => void;
  onInsertEventIntoNote: (event: CalendarEvent) => void;
  onCopyEventMarkdown: (event: CalendarEvent) => void;
  onOpenMeetingLink: (url: string) => void;
  onVisibleMonthChange?: (year: number, monthZeroBased: number) => void;
  onClose: () => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function formatReadableDayHeader(dateKey: string, todayKey: string): string {
  if (dateKey === todayKey) {
    const dt = parseDateKey(dateKey);
    return `Today · ${dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`;
  }
  const tomorrowKey = addDaysToDateKey(todayKey, 1);
  if (dateKey === tomorrowKey) {
    const dt = parseDateKey(dateKey);
    return `Tomorrow · ${dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`;
  }
  const dt = parseDateKey(dateKey);
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: dt.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

function formatSyncStamp(iso: string, timeFormat: CalendarTimeFormat): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: timeFormat === '12h',
  });
}

export const CalendarSidebar: React.FC<CalendarSidebarProps> = ({
  sources,
  events,
  statuses,
  isSyncing,
  lastSyncedAt,
  weekStartsOn,
  timeFormat,
  showDeclinedEvents = false,
  showDatedNotes = true,
  showTasks = true,
  tasks = [],
  noteDateFormat = DEFAULT_CALENDAR_NOTE_DATE_FORMAT,
  noteFolder,
  filenamePattern,
  workspaceTree,
  activeFilePath,
  hasActiveMarkdownTab,
  onRefresh,
  onToggleSource,
  onToggleDatedNotes,
  onToggleShowTasks,
  onToggleTask,
  onUpdateTaskDueDate,
  onOpenFile,
  onOpenCalendarSettings,
  onCreateOrOpenNote,
  onInsertEventIntoNote,
  onCopyEventMarkdown,
  onOpenMeetingLink,
  onVisibleMonthChange,
  onClose,
}) => {
  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const todayKey = useMemo(() => formatLocalDateKey(now), [now]);
  const todayDate = useMemo(() => parseDateKey(todayKey), [todayKey]);

  const [viewYear, setViewYear] = useState(todayDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(todayDate.getMonth());
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [agendaMode, setAgendaMode] = useState<'day' | 'upcoming'>('day');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [copiedEventId, setCopiedEventId] = useState<string | null>(null);
  const [togglingTaskKey, setTogglingTaskKey] = useState<string | null>(null);
  const [updatingDueKey, setUpdatingDueKey] = useState<string | null>(null);
  const [duePickerTarget, setDuePickerTarget] = useState<{
    task: TaskItem;
    anchorEl: HTMLElement;
  } | null>(null);
  const [scrollNonce, setScrollNonce] = useState(0);
  const eventListRef = useRef<HTMLDivElement | null>(null);
  const eventNodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const initialAutoScrolledRef = useRef(false);

  const statusByCalendar = useMemo(() => {
    const map = new Map<string, FeedStatus>();
    for (const s of statuses) {
      map.set(s.calendarId, s);
    }
    return map;
  }, [statuses]);

  const enabledIds = useMemo(
    () => new Set(sources.filter((s) => s.enabled).map((s) => s.id)),
    [sources]
  );

  const visibleEvents = useMemo(
    () =>
      events.filter(
        (ev) =>
          enabledIds.has(ev.calendarId) &&
          isTitledCalendarEvent(ev) &&
          (showDeclinedEvents || ev.responseStatus !== 'declined')
      ),
    [events, enabledIds, showDeclinedEvents]
  );

  const datedNotes = useMemo(
    () => (showDatedNotes ? extractDatedNotesFromTree(workspaceTree, noteDateFormat) : []),
    [showDatedNotes, workspaceTree, noteDateFormat]
  );

  const datedNotesByDate = useMemo(() => {
    const map = new Map<string, DatedCalendarNote[]>();
    for (const note of datedNotes) {
      const list = map.get(note.dateKey) || [];
      list.push(note);
      map.set(note.dateKey, list);
    }
    return map;
  }, [datedNotes]);

  const datedTasks = useMemo(
    () => (showTasks && workspaceTree ? tasks.filter((t) => Boolean(t.dueDate)) : []),
    [showTasks, workspaceTree, tasks]
  );

  const tasksByDate = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const task of datedTasks) {
      const list = map.get(task.dueDate) || [];
      list.push(task);
      map.set(task.dueDate, list);
    }
    for (const [dateKey, list] of map.entries()) {
      map.set(dateKey, sortCalendarDayTasks(list));
    }
    return map;
  }, [datedTasks]);

  const overdueOpenTasks = useMemo(
    () => (showTasks && workspaceTree ? getOverdueOpenTasks(datedTasks, todayKey) : []),
    [showTasks, workspaceTree, datedTasks, todayKey]
  );

  const openDatedTaskCount = useMemo(
    () => datedTasks.filter((t) => !t.done).length,
    [datedTasks]
  );

  const monthCells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth, weekStartsOn),
    [viewYear, viewMonth, weekStartsOn]
  );

  const weekdayLabels = useMemo(() => getWeekdayLabels(weekStartsOn), [weekStartsOn]);

  // Map dateKey -> unique calendar colors for mini-calendar dots (events, open tasks, dated notes)
  const dotsByDate = useMemo(() => {
    const map = new Map<string, string[]>();
    if (monthCells.length === 0) return map;
    const gridStart = monthCells[0].dateKey;
    const gridEnd = monthCells[monthCells.length - 1].dateKey;

    for (const ev of visibleEvents) {
      const evStart = ev.startDate;
      const evEnd = ev.endDate || ev.startDate;
      if (evEnd < gridStart || evStart > gridEnd) continue;

      let cursor = evStart < gridStart ? gridStart : evStart;
      const stop = evEnd > gridEnd ? gridEnd : evEnd;
      let guard = 0;
      while (cursor <= stop && guard < 45) {
        guard++;
        const colors = map.get(cursor) || [];
        const color = ev.calendarColor || '#3b82f6';
        if (!colors.includes(color) && colors.length < 4) {
          colors.push(color);
          map.set(cursor, colors);
        }
        cursor = addDaysToDateKey(cursor, 1);
      }
    }

    if (showTasks && workspaceTree) {
      for (const [dateKey, dayTasks] of tasksByDate.entries()) {
        if (dateKey < gridStart || dateKey > gridEnd) continue;
        if (!dayTasks.some((t) => !t.done)) continue;
        const colors = map.get(dateKey) || [];
        if (!colors.includes(CALENDAR_TASKS_COLOR) && colors.length < 4) {
          colors.push(CALENDAR_TASKS_COLOR);
          map.set(dateKey, colors);
        }
      }
    }

    if (showDatedNotes) {
      for (const dateKey of datedNotesByDate.keys()) {
        if (dateKey < gridStart || dateKey > gridEnd) continue;
        const colors = map.get(dateKey) || [];
        if (!colors.includes(DATED_NOTES_COLOR) && colors.length < 4) {
          colors.push(DATED_NOTES_COLOR);
          map.set(dateKey, colors);
        }
      }
    }
    return map;
  }, [monthCells, visibleEvents, showTasks, workspaceTree, tasksByDate, showDatedNotes, datedNotesByDate]);

  const trimmedQuery = searchQuery.trim().toLowerCase();

  // Compute grouped events, tasks, and dated notes for current mode or search
  const groupedAgenda = useMemo(() => {
    const groups: Array<{
      dateKey: string;
      overdueTasks: TaskItem[];
      items: CalendarEvent[];
      tasks: TaskItem[];
      notes: DatedCalendarNote[];
    }> = [];

    if (trimmedQuery) {
      const eventMatches = visibleEvents.filter((ev) => {
        const hay = [
          ev.title,
          ev.location,
          ev.description,
          ev.organizer,
          ev.calendarName,
          ...(ev.attendees || []).map((a) => `${a.name} ${a.email}`),
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(trimmedQuery);
      });
      const taskMatches = datedTasks.filter((task) => {
        const hay = [
          task.text,
          task.noteTitle,
          task.notePath,
          task.section,
          task.dueDate,
          ...(task.tags || []).map((t) => `#${t}`),
          ...(task.people || []).map((p) => `@${p.name}`),
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(trimmedQuery);
      });
      const noteMatches = datedNotes.filter((note) => {
        const hay = [note.title, note.name, note.folder, note.dateKey].join(' ').toLowerCase();
        return hay.includes(trimmedQuery);
      });

      const byDate = new Map<
        string,
        { items: CalendarEvent[]; tasks: TaskItem[]; notes: DatedCalendarNote[] }
      >();
      for (const ev of eventMatches) {
        const bucket = byDate.get(ev.startDate) || { items: [], tasks: [], notes: [] };
        bucket.items.push(ev);
        byDate.set(ev.startDate, bucket);
      }
      for (const task of taskMatches) {
        const bucket = byDate.get(task.dueDate) || { items: [], tasks: [], notes: [] };
        bucket.tasks.push(task);
        byDate.set(task.dueDate, bucket);
      }
      for (const note of noteMatches) {
        const bucket = byDate.get(note.dateKey) || { items: [], tasks: [], notes: [] };
        bucket.notes.push(note);
        byDate.set(note.dateKey, bucket);
      }
      for (const [dateKey, bucket] of Array.from(byDate.entries()).sort((a, b) =>
        a[0].localeCompare(b[0])
      )) {
        groups.push({
          dateKey,
          overdueTasks: [],
          items: bucket.items,
          tasks: sortCalendarDayTasks(bucket.tasks),
          notes: bucket.notes,
        });
      }
      return groups;
    }

    if (agendaMode === 'day') {
      const overdueTasks = selectedDate === todayKey ? overdueOpenTasks : [];
      const items = visibleEvents.filter((ev) => eventOccursOnDate(ev, selectedDate));
      const dayTasks = tasksByDate.get(selectedDate) || [];
      const notes = datedNotesByDate.get(selectedDate) || [];
      groups.push({ dateKey: selectedDate, overdueTasks, items, tasks: dayTasks, notes });
      return groups;
    }

    // Upcoming 7 days starting from selectedDate
    for (let offset = 0; offset < 7; offset++) {
      const dayKey = addDaysToDateKey(selectedDate, offset);
      const overdueTasks = dayKey === todayKey ? overdueOpenTasks : [];
      const items = visibleEvents.filter((ev) => eventOccursOnDate(ev, dayKey));
      const dayTasks = tasksByDate.get(dayKey) || [];
      const notes = datedNotesByDate.get(dayKey) || [];
      if (overdueTasks.length > 0 || items.length > 0 || dayTasks.length > 0 || notes.length > 0) {
        groups.push({ dateKey: dayKey, overdueTasks, items, tasks: dayTasks, notes });
      }
    }
    return groups;
  }, [
    visibleEvents,
    datedTasks,
    tasksByDate,
    overdueOpenTasks,
    datedNotes,
    datedNotesByDate,
    trimmedQuery,
    agendaMode,
    selectedDate,
    todayKey,
  ]);

  const todayEvents = useMemo(
    () => visibleEvents.filter((ev) => eventOccursOnDate(ev, todayKey)),
    [visibleEvents, todayKey]
  );

  const todayFocus = useMemo(
    () => findDayFocusEvent(todayEvents, todayKey, now),
    [todayEvents, todayKey, now]
  );

  const selectedDayEvents = useMemo(
    () => visibleEvents.filter((ev) => eventOccursOnDate(ev, selectedDate)),
    [visibleEvents, selectedDate]
  );

  const selectedDayFocus = useMemo(
    () => findDayFocusEvent(selectedDayEvents, selectedDate, now),
    [selectedDayEvents, selectedDate, now]
  );

  // Auto-scroll to current/next meeting once when Today's events first load
  useEffect(() => {
    if (initialAutoScrolledRef.current) return;
    if (agendaMode !== 'day' || trimmedQuery || selectedDate !== todayKey) return;
    if (!selectedDayFocus) return;
    initialAutoScrolledRef.current = true;
    setScrollNonce((n) => n + 1);
  }, [agendaMode, trimmedQuery, selectedDate, todayKey, selectedDayFocus]);

  // Execute smooth scroll to the focused event (next/current meeting on today, or first timed meeting)
  useEffect(() => {
    if (scrollNonce === 0) return;
    if (agendaMode !== 'day' || trimmedQuery) return;

    const raf = window.requestAnimationFrame(() => {
      const targetId = selectedDayFocus?.eventId;
      const node = targetId ? eventNodeRefs.current.get(targetId) : null;
      if (node) {
        node.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (eventListRef.current) {
        eventListRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [scrollNonce, agendaMode, trimmedQuery, selectedDate, selectedDayFocus?.eventId]);

  const navigateMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
    onVisibleMonthChange?.(next.getFullYear(), next.getMonth());
  };

  const handleJumpToday = () => {
    const current = new Date();
    const key = formatLocalDateKey(current);
    setNow(current);
    setViewYear(current.getFullYear());
    setViewMonth(current.getMonth());
    setSelectedDate(key);
    setAgendaMode('day');
    setSearchQuery('');
    setScrollNonce((n) => n + 1);
    onVisibleMonthChange?.(current.getFullYear(), current.getMonth());
  };

  const handleClickSelectedDayMode = () => {
    const current = new Date();
    setNow(current);
    setAgendaMode('day');
    setSearchQuery('');
    const dt = parseDateKey(selectedDate);
    if (dt.getFullYear() !== viewYear || dt.getMonth() !== viewMonth) {
      setViewYear(dt.getFullYear());
      setViewMonth(dt.getMonth());
      onVisibleMonthChange?.(dt.getFullYear(), dt.getMonth());
    }
    setScrollNonce((n) => n + 1);
  };

  const handleSelectCell = (dateKey: string) => {
    setNow(new Date());
    setSelectedDate(dateKey);
    const dt = parseDateKey(dateKey);
    if (dt.getFullYear() !== viewYear || dt.getMonth() !== viewMonth) {
      setViewYear(dt.getFullYear());
      setViewMonth(dt.getMonth());
      onVisibleMonthChange?.(dt.getFullYear(), dt.getMonth());
    }
    if (agendaMode === 'day') {
      setScrollNonce((n) => n + 1);
    }
  };

  const handleCopy = (ev: CalendarEvent) => {
    onCopyEventMarkdown(ev);
    setCopiedEventId(ev.id);
    window.setTimeout(() => {
      setCopiedEventId((prev) => (prev === ev.id ? null : prev));
    }, 1500);
  };

  const handleToggleTaskClick = async (task: TaskItem) => {
    if (!onToggleTask || togglingTaskKey === task.id) return;
    setTogglingTaskKey(task.id);
    try {
      await onToggleTask(task.notePath, task.lineNumber);
    } finally {
      setTogglingTaskKey(null);
    }
  };

  const handleOpenDuePicker = (task: TaskItem, e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    if (!onUpdateTaskDueDate) return;
    const anchorEl = e.currentTarget;
    setDuePickerTarget((prev) =>
      prev && prev.task.id === task.id ? null : { task, anchorEl }
    );
  };

  const handleSelectDueDate = async (nextDueDate: string) => {
    if (!duePickerTarget || !onUpdateTaskDueDate) return;
    const { task } = duePickerTarget;
    if (nextDueDate === task.dueDate) return;
    if (updatingDueKey === task.id) return;
    setUpdatingDueKey(task.id);
    try {
      await onUpdateTaskDueDate(task.notePath, task.lineNumber, nextDueDate);
    } finally {
      setUpdatingDueKey(null);
    }
  };

  const renderTaskCard = (task: TaskItem, keyPrefix: string, forceOverdue = false) => {
    const busyToggle = togglingTaskKey === task.id;
    const busyDue = updatingDueKey === task.id;
    const isOverdue = !task.done && (forceOverdue || (Boolean(task.dueDate) && task.dueDate < todayKey));
    const isDueToday = !task.done && task.dueDate === todayKey;

    return (
      <div
        key={`${keyPrefix}:${task.id}`}
        className={`rounded-lg border px-2 py-1.5 flex items-start gap-2 transition-colors ${
          task.done
            ? 'bg-zinc-900/30 border-zinc-800/60 opacity-65 hover:opacity-95'
            : isOverdue
            ? 'bg-rose-950/20 border-rose-500/30 hover:border-rose-400/50'
            : 'bg-zinc-900/50 border-zinc-800/80 hover:border-amber-500/35 hover:bg-zinc-900/80'
        }`}
      >
        <span
          className="w-1 self-stretch rounded-full shrink-0 mt-0.5"
          style={{
            backgroundColor: task.done
              ? '#52525b'
              : isOverdue
              ? '#f43f5e'
              : CALENDAR_TASKS_COLOR,
          }}
        />
        <button
          type="button"
          disabled={!onToggleTask || busyToggle}
          onClick={() => void handleToggleTaskClick(task)}
          title={task.done ? 'Mark as open' : 'Mark as done'}
          className="mt-0.5 text-zinc-400 hover:text-amber-300 shrink-0 disabled:opacity-50"
        >
          {task.done ? (
            <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Square
              className={`w-3.5 h-3.5 ${isOverdue ? 'text-rose-400' : 'text-amber-400'}`}
            />
          )}
        </button>
        <div className="min-w-0 flex-1">
          <div
            onClick={() => onOpenFile?.(task.notePath, task.lineNumber)}
            className={`text-xs leading-snug break-words cursor-pointer ${
              task.done
                ? 'line-through text-zinc-500'
                : 'text-zinc-100 hover:text-white'
            }`}
          >
            {task.text}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {task.priority && (
              <span
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded border text-[9px] font-medium ${PRIORITY_META[task.priority].badgeClass}`}
              >
                <Flag className="w-2.5 h-2.5" />
                <span>{PRIORITY_META[task.priority].label}</span>
              </span>
            )}
            {task.dueDate && (
              <button
                type="button"
                disabled={!onUpdateTaskDueDate || busyDue}
                onClick={(e) => handleOpenDuePicker(task, e)}
                title={
                  onUpdateTaskDueDate
                    ? `Due ${task.dueDate} — click to reschedule or clear`
                    : `Due ${task.dueDate}`
                }
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded border text-[9px] font-medium transition-colors disabled:cursor-default ${
                  isOverdue
                    ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border-rose-500/40'
                    : isDueToday
                    ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40'
                    : task.done
                    ? 'bg-zinc-800/70 hover:bg-zinc-700/80 text-zinc-500 border-zinc-700/60'
                    : 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border-sky-500/30'
                }`}
              >
                <Calendar className="w-2.5 h-2.5" />
                <span>{formatDueDateLabel(task.dueDate, todayKey)}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenFile?.(task.notePath, task.lineNumber)}
              title={`${task.notePath}:${task.lineNumber}`}
              className="inline-flex items-center gap-1 text-[10px] text-zinc-500 hover:text-zinc-300 truncate max-w-full"
            >
              <FileText className="w-2.5 h-2.5 shrink-0 text-sky-400/80" />
              <span className="truncate">{task.noteTitle}</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  const failedStatuses = useMemo(
    () => statuses.filter((s) => s.error && enabledIds.has(s.calendarId)),
    [statuses, enabledIds]
  );

  const anyFromCache = useMemo(
    () => statuses.some((s) => s.fromCache && enabledIds.has(s.calendarId)),
    [statuses, enabledIds]
  );

  return (
    <div className="h-full bg-workspace-bg flex flex-col select-none text-xs text-zinc-300">
      {/* Header */}
      <div className="h-9 px-3 border-b border-workspace-border flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5 font-semibold text-[11px] tracking-wider uppercase text-zinc-400">
          <CalendarDays className="w-3.5 h-3.5 text-blue-400" />
          <span>Calendar</span>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isSyncing || sources.length === 0}
            title="Sync Calendars Now"
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-40 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-blue-400' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onOpenCalendarSettings}
            title="Calendar Settings & Feeds"
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close Calendar Panel"
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Empty State when no calendars configured and neither dated notes nor tasks are active */}
      {sources.length === 0 &&
      (!showDatedNotes || !workspaceTree) &&
      (!showTasks || !workspaceTree) ? (
        <div className="flex-1 flex flex-col items-center justify-center p-5 text-center">
          <CalendarDays className="w-10 h-10 text-zinc-600 stroke-[1.3] mb-3" />
          <div className="text-sm font-medium text-zinc-200 mb-1">No Calendars Connected</div>
          <p className="text-[11px] text-zinc-400 leading-relaxed mb-4">
            Add remote iCal (.ics / webcal://) feeds from Google, Outlook, Nextcloud, or Apple iCloud,
            or enable Tasks or Dated Notes in Calendar settings to browse workspace schedules.
          </p>
          <button
            type="button"
            onClick={onOpenCalendarSettings}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Calendar</span>
          </button>
        </div>
      ) : (
        <>
          {/* Quick Calendar & Dated Notes Filter Pills */}
          <div className="px-2.5 py-2 border-b border-workspace-border flex flex-wrap gap-1 shrink-0">
            {sources.map((src) => {
              const st = statusByCalendar.get(src.id);
              const hasErr = Boolean(st?.error && src.enabled);
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => onToggleSource(src.id)}
                  title={
                    hasErr
                      ? `${src.name}: ${st?.error}`
                      : src.enabled
                      ? `Hide ${src.name}`
                      : `Show ${src.name}`
                  }
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] border transition-colors max-w-full ${
                    src.enabled
                      ? 'bg-zinc-800/80 text-zinc-200 border-zinc-700 hover:bg-zinc-800'
                      : 'bg-zinc-900/40 text-zinc-500 border-zinc-800/80 hover:text-zinc-300'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      backgroundColor: src.enabled ? src.color || '#3b82f6' : '#52525b',
                    }}
                  />
                  <span className="truncate max-w-[110px]">{src.name}</span>
                  {hasErr && <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />}
                </button>
              );
            })}

            {workspaceTree && onToggleShowTasks && (
              <button
                type="button"
                onClick={onToggleShowTasks}
                title={
                  showTasks
                    ? 'Hide workspace tasks with due dates'
                    : 'Show workspace tasks with due dates'
                }
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] border transition-colors ${
                  showTasks
                    ? 'bg-amber-500/15 text-amber-200 border-amber-500/40 hover:bg-amber-500/25'
                    : 'bg-zinc-900/40 text-zinc-500 border-zinc-800/80 hover:text-zinc-300'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: showTasks ? CALENDAR_TASKS_COLOR : '#52525b',
                  }}
                />
                <span>Tasks</span>
              </button>
            )}

            {workspaceTree && onToggleDatedNotes && (
              <button
                type="button"
                onClick={onToggleDatedNotes}
                title={
                  showDatedNotes
                    ? `Hide dated workspace notes (${noteDateFormat})`
                    : `Show dated workspace notes (${noteDateFormat})`
                }
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] border transition-colors ${
                  showDatedNotes
                    ? 'bg-purple-500/15 text-purple-200 border-purple-500/40 hover:bg-purple-500/25'
                    : 'bg-zinc-900/40 text-zinc-500 border-zinc-800/80 hover:text-zinc-300'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: showDatedNotes ? DATED_NOTES_COLOR : '#52525b',
                  }}
                />
                <span>Notes</span>
              </button>
            )}

            {sources.length === 0 && (
              <button
                type="button"
                onClick={onOpenCalendarSettings}
                title="Connect an iCal (.ics / webcal://) feed"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border border-dashed border-zinc-700 text-zinc-400 hover:text-zinc-200 hover:border-zinc-500 transition-colors"
              >
                <Plus className="w-3 h-3 shrink-0" />
                <span>Add iCal</span>
              </button>
            )}
          </div>

          {/* Mini Month Calendar */}
          <div className="px-2.5 pt-2.5 pb-2 border-b border-workspace-border shrink-0">
            <div className="flex items-center justify-between mb-2">
              <div className="font-semibold text-xs text-zinc-100">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </div>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={handleJumpToday}
                  className="px-1.5 py-0.5 rounded text-[10px] font-medium text-zinc-300 hover:text-white bg-zinc-800/80 hover:bg-zinc-700 border border-zinc-700/70 mr-1 transition-colors"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => navigateMonth(-1)}
                  title="Previous Month"
                  className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => navigateMonth(1)}
                  title="Next Month"
                  className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-0.5 text-center mb-1">
              {weekdayLabels.map((lbl) => (
                <div key={lbl} className="text-[10px] font-medium text-zinc-500 py-0.5">
                  {lbl}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-0.5">
              {monthCells.map((cell) => {
                const isSelected = cell.dateKey === selectedDate;
                const isToday = cell.dateKey === todayKey;
                const dots = dotsByDate.get(cell.dateKey) || [];
                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => handleSelectCell(cell.dateKey)}
                    className={`h-7 rounded flex flex-col items-center justify-center relative transition-colors ${
                      isSelected
                        ? 'bg-blue-600 text-white font-semibold'
                        : isToday
                        ? 'bg-blue-500/15 text-blue-300 font-semibold ring-1 ring-inset ring-blue-500/40 hover:bg-blue-500/25'
                        : cell.inCurrentMonth
                        ? 'text-zinc-200 hover:bg-zinc-800/80'
                        : 'text-zinc-600 hover:bg-zinc-800/40'
                    }`}
                  >
                    <span className="text-[11px] leading-none">{cell.dayOfMonth}</span>
                    <div className="flex items-center gap-0.5 mt-0.5 h-1">
                      {dots.map((color, idx) => (
                        <span
                          key={idx}
                          className="w-1 h-1 rounded-full"
                          style={{ backgroundColor: isSelected ? '#ffffff' : color }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Agenda Mode Toggle & Search */}
          <div className="px-2.5 py-2 border-b border-workspace-border space-y-2 shrink-0">
            <div className="grid grid-cols-2 gap-1 bg-zinc-950 p-0.5 rounded-lg border border-zinc-800">
              <button
                type="button"
                onClick={handleClickSelectedDayMode}
                title="Show selected day and jump to the current or next meeting"
                className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                  agendaMode === 'day'
                    ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Selected Day
              </button>
              <button
                type="button"
                onClick={() => setAgendaMode('upcoming')}
                className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                  agendaMode === 'upcoming'
                    ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Upcoming 7d
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  showTasks && showDatedNotes
                    ? 'Search events, tasks & notes...'
                    : showTasks
                    ? 'Search events & tasks...'
                    : showDatedNotes
                    ? 'Search events & notes...'
                    : 'Search events...'
                }
                className="w-full bg-zinc-900/80 border border-zinc-800 rounded-md pl-7 pr-6 py-1 text-[11px] text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-blue-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Sync Warning Banner */}
          {failedStatuses.length > 0 && (
            <div className="px-2.5 py-1.5 bg-amber-500/10 border-b border-amber-500/20 text-[11px] text-amber-300 flex items-start gap-1.5 shrink-0">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div>
                  <span className="font-medium">
                    {failedStatuses.length === 1 ? '1 feed failed to sync' : `${failedStatuses.length} feeds failed to sync`}
                  </span>
                  {anyFromCache && <span className="text-amber-300/80"> (showing cached events)</span>}
                </div>
                <div
                  className="text-[10px] text-amber-200/80 break-words leading-snug"
                  title={failedStatuses[0].error}
                >
                  {failedStatuses[0].error}
                </div>
              </div>
            </div>
          )}

          {/* Scrollable Event, Task & Dated Notes List */}
          <div ref={eventListRef} className="flex-1 overflow-y-auto px-2.5 py-2 space-y-3">
            {groupedAgenda.length === 0 ||
            (groupedAgenda.length === 1 &&
              groupedAgenda[0].overdueTasks.length === 0 &&
              groupedAgenda[0].items.length === 0 &&
              groupedAgenda[0].tasks.length === 0 &&
              groupedAgenda[0].notes.length === 0) ? (
              <div className="py-8 text-center text-[11px] text-zinc-500">
                {trimmedQuery
                  ? `No matches for "${searchQuery.trim()}"`
                  : agendaMode === 'day'
                  ? `Nothing scheduled on ${formatReadableDayHeader(selectedDate, todayKey)}`
                  : 'No events, tasks, or dated notes in the next 7 days'}
              </div>
            ) : (
              groupedAgenda.map((group) => (
                <div key={group.dateKey} className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 px-0.5">
                    {formatReadableDayHeader(group.dateKey, todayKey)}
                  </div>

                  {/* Overdue Open Tasks Block (surfaced at top of Today's agenda) */}
                  {group.overdueTasks.length > 0 && (
                    <div className="space-y-1 pb-1">
                      <div className="flex items-center gap-1 text-[10px] font-semibold text-rose-300/90 px-0.5">
                        <AlertCircle className="w-2.5 h-2.5 shrink-0" />
                        <span>Overdue ({group.overdueTasks.length})</span>
                      </div>
                      {group.overdueTasks.map((task) => renderTaskCard(task, 'overdue', true))}
                    </div>
                  )}

                  {group.items.map((ev) => {
                    const isExpanded = expandedEventId === ev.id;
                    const timeRange = formatEventTimeRange(ev, timeFormat);
                    const targetPath = buildEventNotePath(
                      ev,
                      noteFolder,
                      filenamePattern,
                      timeFormat
                    );
                    const noteExists = doesPathExistInTree(workspaceTree, targetPath);
                    const isTodayGroup = group.dateKey === todayKey;
                    const isNowEvent =
                      isTodayGroup && todayFocus?.eventId === ev.id && todayFocus.status === 'now';
                    const isNextEvent =
                      isTodayGroup && todayFocus?.eventId === ev.id && todayFocus.status === 'next';
                    const isPastToday =
                      isTodayGroup &&
                      !ev.allDay &&
                      !isNowEvent &&
                      !isNextEvent &&
                      new Date(ev.end || ev.start).getTime() <= now.getTime();
                    const rsvp = ev.responseStatus || '';
                    const isTentative = rsvp === 'tentative';
                    const isNeedsAction = rsvp === 'needs-action';
                    const isDeclined = rsvp === 'declined';
                    const isAccepted = rsvp === 'accepted';

                    return (
                      <div
                        key={ev.id}
                        ref={(el) => {
                          if (el) {
                            eventNodeRefs.current.set(ev.id, el);
                          } else {
                            eventNodeRefs.current.delete(ev.id);
                          }
                        }}
                        className={`rounded-lg border transition-colors overflow-hidden scroll-mt-2 ${
                          isExpanded
                            ? 'bg-zinc-900 border-zinc-700'
                            : isDeclined
                            ? 'bg-zinc-900/30 border-rose-500/25 opacity-60 hover:opacity-90'
                            : isNowEvent
                            ? 'bg-emerald-950/30 border-emerald-500/40 hover:border-emerald-400/60'
                            : isNextEvent
                            ? 'bg-blue-950/30 border-blue-500/40 hover:border-blue-400/60'
                            : isTentative
                            ? `bg-amber-950/15 border-dashed border-amber-500/40 hover:border-amber-400/60 ${isPastToday ? 'opacity-65 hover:opacity-100' : ''}`
                            : isNeedsAction
                            ? `bg-zinc-900/40 border-dashed border-zinc-600/70 hover:border-zinc-500 ${isPastToday ? 'opacity-65 hover:opacity-100' : ''}`
                            : isPastToday
                            ? 'bg-zinc-900/35 border-zinc-800/60 opacity-65 hover:opacity-100 hover:border-zinc-700'
                            : 'bg-zinc-900/50 border-zinc-800/80 hover:border-zinc-700 hover:bg-zinc-900/80'
                        }`}
                      >
                        {/* Event Summary Row */}
                        <button
                          type="button"
                          onClick={() => setExpandedEventId(isExpanded ? null : ev.id)}
                          className="w-full text-left p-2 flex gap-2 items-start"
                        >
                          <span
                            className="w-1 self-stretch rounded-full shrink-0 mt-0.5"
                            style={{ backgroundColor: ev.calendarColor || '#3b82f6' }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1 text-[10px] text-zinc-400">
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span className="font-mono truncate">{timeRange}</span>
                                {isNowEvent && (
                                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[9px] font-semibold uppercase tracking-wide shrink-0">
                                    Now
                                  </span>
                                )}
                                {isNextEvent && (
                                  <span className="px-1.5 py-0.2 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 text-[9px] font-semibold uppercase tracking-wide shrink-0">
                                    Next
                                  </span>
                                )}
                                {isTentative && (
                                  <span
                                    title="Tentative (Maybe)"
                                    className="px-1.5 py-0.2 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[9px] font-medium shrink-0"
                                  >
                                    Maybe
                                  </span>
                                )}
                                {isNeedsAction && (
                                  <span
                                    title="No response yet"
                                    className="px-1.5 py-0.2 rounded-full bg-zinc-700/60 text-zinc-300 border border-zinc-600/70 text-[9px] font-medium shrink-0"
                                  >
                                    No reply
                                  </span>
                                )}
                                {isDeclined && (
                                  <span
                                    title="Declined (No)"
                                    className="px-1.5 py-0.2 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[9px] font-medium shrink-0"
                                  >
                                    Declined
                                  </span>
                                )}
                              </span>
                              <span className="flex items-center gap-1 shrink-0">
                                {isAccepted && (
                                  <span title="Accepted (Yes)">
                                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                  </span>
                                )}
                                {ev.meetingLink && (
                                  <span title="Meeting link available">
                                    <Video className="w-3 h-3 text-sky-400" />
                                  </span>
                                )}
                                {ev.isRecurring && (
                                  <span title="Recurring event">
                                    <Repeat className="w-2.5 h-2.5 text-zinc-500" />
                                  </span>
                                )}
                                {noteExists && (
                                  <span title={`Note exists: ${targetPath}`}>
                                    <FileCheck className="w-3 h-3 text-emerald-400" />
                                  </span>
                                )}
                              </span>
                            </div>
                            <div
                              className={`text-xs font-medium leading-snug mt-0.5 break-words ${
                                isDeclined ? 'line-through text-zinc-500' : 'text-zinc-100'
                              }`}
                            >
                              {ev.title}
                            </div>
                            {!isExpanded && (ev.location || (ev.attendees && ev.attendees.length > 0)) && (
                              <div className="flex items-center gap-2 mt-1 text-[10px] text-zinc-500 truncate">
                                {ev.location && (
                                  <span className="truncate flex items-center gap-0.5">
                                    <MapPin className="w-2.5 h-2.5 shrink-0" />
                                    <span className="truncate">{ev.location}</span>
                                  </span>
                                )}
                                {ev.attendees && ev.attendees.length > 0 && (
                                  <span className="shrink-0 flex items-center gap-0.5">
                                    <Users className="w-2.5 h-2.5 shrink-0" />
                                    {ev.attendees.length}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </button>

                        {/* Expanded Details & Note Actions */}
                        {isExpanded && (
                          <div className="px-2.5 pb-2.5 pt-1 border-t border-zinc-800/80 space-y-2 text-[11px] select-text">
                            <div className="space-y-1 text-zinc-400">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: ev.calendarColor || '#3b82f6' }}
                                  />
                                  <span className="text-zinc-300 font-medium truncate">
                                    {ev.calendarName}
                                  </span>
                                </div>
                                {rsvp && (
                                  <span
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 ${
                                      isAccepted
                                        ? 'bg-emerald-500/15 text-emerald-300'
                                        : isTentative
                                        ? 'bg-amber-500/15 text-amber-300'
                                        : isDeclined
                                        ? 'bg-rose-500/15 text-rose-300'
                                        : 'bg-zinc-800 text-zinc-300'
                                    }`}
                                  >
                                    {isAccepted && <CheckCircle2 className="w-3 h-3" />}
                                    {isTentative && <HelpCircle className="w-3 h-3" />}
                                    {isNeedsAction && <Clock className="w-3 h-3" />}
                                    {isDeclined && <XCircle className="w-3 h-3" />}
                                    <span>RSVP: {formatResponseStatusLabel(rsvp)}</span>
                                  </span>
                                )}
                              </div>

                              {ev.location && (
                                <div className="flex items-start gap-1.5">
                                  <MapPin className="w-3 h-3 text-zinc-500 shrink-0 mt-0.5" />
                                  <span className="break-words">{ev.location}</span>
                                </div>
                              )}

                              {ev.organizer && (
                                <div className="flex items-start gap-1.5">
                                  <User className="w-3 h-3 text-zinc-500 shrink-0 mt-0.5" />
                                  <span className="break-words">{ev.organizer}</span>
                                </div>
                              )}

                              {ev.attendees && ev.attendees.length > 0 && (
                                <div className="flex items-start gap-1.5">
                                  <Users className="w-3 h-3 text-zinc-500 shrink-0 mt-0.5" />
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    {sortAttendeesByParticipation(ev.attendees)
                                      .slice(0, 8)
                                      .map((att, idx) => {
                                      const st = (att.status || '').toUpperCase();
                                      return (
                                        <div key={idx} className="flex items-center gap-1.5 text-zinc-300 min-w-0">
                                          {st === 'ACCEPTED' ? (
                                            <span title="Accepted" className="shrink-0">
                                              <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400" />
                                            </span>
                                          ) : st === 'TENTATIVE' ? (
                                            <span title="Maybe" className="shrink-0">
                                              <HelpCircle className="w-2.5 h-2.5 text-amber-400" />
                                            </span>
                                          ) : st === 'DECLINED' ? (
                                            <span title="Declined" className="shrink-0">
                                              <XCircle className="w-2.5 h-2.5 text-rose-400" />
                                            </span>
                                          ) : (
                                            <span title="No reply" className="shrink-0">
                                              <Clock className="w-2.5 h-2.5 text-zinc-500" />
                                            </span>
                                          )}
                                          <span
                                            className={`truncate ${
                                              st === 'DECLINED' ? 'line-through text-zinc-500' : ''
                                            }`}
                                          >
                                            {att.name || att.email}
                                          </span>
                                        </div>
                                      );
                                    })}
                                    {ev.attendees.length > 8 && (
                                      <div className="text-[10px] text-zinc-500">
                                        +{ev.attendees.length - 8} more attendees
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>

                            {ev.description && (
                              <div className="bg-zinc-950/70 border border-zinc-800/80 rounded p-2 text-[11px] text-zinc-300 whitespace-pre-wrap break-words max-h-36 overflow-y-auto leading-relaxed">
                                {ev.description}
                              </div>
                            )}

                            {/* Action Buttons */}
                            <div className="flex flex-wrap gap-1.5 pt-1 select-none">
                              <button
                                type="button"
                                onClick={() => onCreateOrOpenNote(ev)}
                                title={
                                  noteExists
                                    ? `Open existing note (${targetPath})`
                                    : `Create note at ${targetPath}`
                                }
                                className={`flex-1 min-w-[96px] flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors ${
                                  noteExists
                                    ? 'bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-blue-600 hover:bg-blue-500 text-white'
                                }`}
                              >
                                {noteExists ? (
                                  <>
                                    <FileCheck className="w-3.5 h-3.5 shrink-0" />
                                    <span>Open Note</span>
                                  </>
                                ) : (
                                  <>
                                    <FilePlus className="w-3.5 h-3.5 shrink-0" />
                                    <span>New Note</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => onInsertEventIntoNote(ev)}
                                disabled={!hasActiveMarkdownTab}
                                title={
                                  hasActiveMarkdownTab
                                    ? 'Insert event summary at cursor in active note'
                                    : 'Open a Markdown note first to insert into it'
                                }
                                className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700/80 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                              >
                                <ArrowDownToLine className="w-3.5 h-3.5 shrink-0" />
                                <span>Insert</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleCopy(ev)}
                                title="Copy event info as Markdown"
                                className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700/80 transition-colors"
                              >
                                {copiedEventId === ev.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span>Copy</span>
                              </button>

                              {(ev.meetingLink || ev.eventLink) && (
                                <div className="w-full flex items-center gap-1.5">
                                  {ev.meetingLink && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenMeetingLink(ev.meetingLink)}
                                      title={ev.meetingLink}
                                      className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-[11px] font-medium bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 transition-colors"
                                    >
                                      <Video className="w-3.5 h-3.5 shrink-0" />
                                      <span>Join Meeting</span>
                                    </button>
                                  )}
                                  {ev.eventLink && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenMeetingLink(ev.eventLink!)}
                                      title={`Open event in calendar (${ev.eventLink})`}
                                      className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700/80 transition-colors"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                      <span>Open Event</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Tasks Due On This Day (below meetings, above dated notes) */}
                  {group.tasks.length > 0 && (
                    <div
                      className={
                        group.items.length > 0 || group.overdueTasks.length > 0
                          ? 'pt-1 space-y-1'
                          : 'space-y-1'
                      }
                    >
                      {(group.items.length > 0 ||
                        group.overdueTasks.length > 0 ||
                        group.notes.length > 0) && (
                        <div className="flex items-center gap-1 text-[10px] font-medium text-amber-300/85 px-0.5 pt-0.5">
                          <CheckSquare className="w-2.5 h-2.5 shrink-0" />
                          <span>Tasks ({group.tasks.length})</span>
                        </div>
                      )}
                      {group.tasks.map((task) => renderTaskCard(task, `day-${group.dateKey}`))}
                    </div>
                  )}

                  {/* Dated Workspace Notes Block (below meetings and tasks) */}
                  {group.notes.length > 0 && (
                    <div
                      className={
                        group.items.length > 0 ||
                        group.tasks.length > 0 ||
                        group.overdueTasks.length > 0
                          ? 'pt-1 space-y-1'
                          : 'space-y-1'
                      }
                    >
                      {(group.items.length > 0 ||
                        group.tasks.length > 0 ||
                        group.overdueTasks.length > 0) && (
                        <div className="flex items-center gap-1 text-[10px] font-medium text-purple-300/80 px-0.5 pt-0.5">
                          <FileText className="w-2.5 h-2.5 shrink-0" />
                          <span>Notes ({group.notes.length})</span>
                        </div>
                      )}
                      {group.notes.map((note) => {
                        const isActive =
                          Boolean(activeFilePath) &&
                          activeFilePath!.replace(/\\/g, '/').toLowerCase() ===
                            note.path.toLowerCase();
                        return (
                          <button
                            key={note.path}
                            type="button"
                            onClick={() => onOpenFile?.(note.path)}
                            title={note.path}
                            className={`w-full text-left px-2 py-1.5 rounded-lg border flex items-start gap-2 transition-colors ${
                              isActive
                                ? 'bg-purple-500/15 border-purple-500/40 text-purple-100'
                                : 'bg-zinc-900/45 border-zinc-800/80 hover:border-purple-500/35 hover:bg-zinc-900/80 text-zinc-200'
                            }`}
                          >
                            <span
                              className="w-1 self-stretch rounded-full shrink-0 mt-0.5"
                              style={{ backgroundColor: DATED_NOTES_COLOR }}
                            />
                            <FileText className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium leading-snug truncate">
                                {note.title}
                              </div>
                              {note.folder && (
                                <div className="text-[10px] text-zinc-500 font-mono truncate mt-0.5">
                                  {note.folder}
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Footer Sync Status */}
          <div className="px-3 py-1.5 border-t border-workspace-border flex items-center justify-between text-[10px] text-zinc-500 shrink-0">
            <span>
              {sources.length === 0
                ? 'Workspace schedule'
                : isSyncing
                ? 'Syncing calendars...'
                : lastSyncedAt
                ? `${anyFromCache ? 'Cached' : 'Synced'} ${formatSyncStamp(lastSyncedAt, timeFormat)}`
                : 'Not synced yet'}
            </span>
            <span>
              {[
                sources.length > 0 ? `${visibleEvents.length} events` : null,
                showTasks && workspaceTree ? `${openDatedTaskCount} tasks` : null,
                showDatedNotes && workspaceTree ? `${datedNotes.length} notes` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>
        </>
      )}

      <DueDatePickerPopover
        anchorEl={duePickerTarget?.anchorEl ?? null}
        currentDueDate={duePickerTarget?.task.dueDate ?? ''}
        todayStr={todayKey}
        weekStartsOn={weekStartsOn}
        onSelectDate={(nextDate) => void handleSelectDueDate(nextDate)}
        onClose={() => setDuePickerTarget(null)}
      />
    </div>
  );
};
