import {
  CalendarAttendee,
  CalendarEvent,
  CalendarTimeFormat,
  CalendarWeekStart,
  DatedCalendarNote,
} from '../types/calendar';
import { FileNode } from '../types/workspace';

export const DEFAULT_CALENDAR_FILENAME_PATTERN = '{{date}} - {{title}}.md';
export const DEFAULT_CALENDAR_NOTE_DATE_FORMAT = 'YYYY-MM-DD';
export const DATED_NOTES_COLOR = '#a855f7'; // purple accent distinct from default blue iCal feeds
export const CALENDAR_TASKS_COLOR = '#f59e0b'; // amber accent matching the Tasks sidebar

export const CALENDAR_NOTE_DATE_PRESETS: Array<{ id: string; label: string }> = [
  { id: 'YYYY-MM-DD', label: 'YYYY-MM-DD (2026-12-18)' },
  { id: 'YYYY_MM_DD', label: 'YYYY_MM_DD (2026_12_18)' },
  { id: 'YYYYMMDD', label: 'YYYYMMDD (20261218)' },
  { id: 'DD.MM.YYYY', label: 'DD.MM.YYYY (18.12.2026)' },
  { id: 'DD-MM-YYYY', label: 'DD-MM-YYYY (18-12-2026)' },
];

export const DEFAULT_CALENDAR_NOTE_TEMPLATE = `---
title: "{{title}}"
date: {{date}}
time: "{{time}}"
calendar: "{{calendar}}"
location: "{{location}}"
---

# {{title}}

- **Date:** {{date}}
- **Time:** {{time}}
- **Calendar:** {{calendar}}
- **Location:** {{location}}
- **Organizer:** {{organizer}}
- **Event:** [Open in Calendar]({{event_link}})
- **Meeting Link:** [Join Meeting]({{meeting_link}})

## Attendees

{{attendees_list}}

## Description

{{description}}

## Notes

- 

## Action Items

- [ ] 
`;

export const CALENDAR_TEMPLATE_PLACEHOLDERS: Array<{ token: string; description: string }> = [
  { token: '{{title}}', description: 'Event title' },
  { token: '{{date}}', description: 'Start date (YYYY-MM-DD)' },
  { token: '{{start_time}}', description: 'Start time (or All day)' },
  { token: '{{end_time}}', description: 'End time' },
  { token: '{{time}}', description: 'Time range (e.g. 14:00 - 15:00 or All day)' },
  { token: '{{calendar}}', description: 'Calendar name' },
  { token: '{{location}}', description: 'Event location' },
  { token: '{{organizer}}', description: 'Event organizer' },
  { token: '{{attendees}}', description: 'Comma-separated attendee names' },
  { token: '{{attendees_list}}', description: 'Markdown bullet list of attendees' },
  { token: '{{rsvp}}', description: 'Your RSVP status (Accepted, Maybe, No reply)' },
  { token: '{{event_link}}', description: 'Link to open the event in Calendar (Google/URL)' },
  { token: '{{meeting_link}}', description: 'Auto-detected Zoom/Teams/Meet URL' },
  { token: '{{description}}', description: 'Cleaned event description' },
];

export function formatLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const dt = parseDateKey(dateKey);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalDateKey(dt);
}

export function formatTimeFromISO(iso: string, timeFormat: CalendarTimeFormat): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const hours = dt.getHours();
  const minutes = String(dt.getMinutes()).padStart(2, '0');
  if (timeFormat === '12h') {
    const suffix = hours >= 12 ? 'PM' : 'AM';
    const h12 = hours % 12 || 12;
    return `${h12}:${minutes} ${suffix}`;
  }
  return `${String(hours).padStart(2, '0')}:${minutes}`;
}

export function formatEventTimeRange(
  event: CalendarEvent,
  timeFormat: CalendarTimeFormat
): string {
  if (event.allDay) {
    if (event.endDate && event.endDate !== event.startDate) {
      return `All day (${event.startDate} to ${event.endDate})`;
    }
    return 'All day';
  }
  const startStr = formatTimeFromISO(event.start, timeFormat);
  const endStr = formatTimeFromISO(event.end, timeFormat);
  if (startStr && endStr && startStr !== endStr) {
    return `${startStr} - ${endStr}`;
  }
  return startStr || 'All day';
}

function attendeeStatusRank(status?: string): number {
  switch ((status || '').toUpperCase().trim()) {
    case 'ACCEPTED':
      return 0;
    case 'TENTATIVE':
      return 1;
    case 'DECLINED':
      return 3;
    default:
      // NEEDS-ACTION or unspecified
      return 2;
  }
}

/**
 * Sorts attendees by participation: Accepted -> Maybe -> No reply -> Declined.
 * Preserves relative order within the same status group.
 */
export function sortAttendeesByParticipation(
  attendees: CalendarAttendee[] | undefined | null
): CalendarAttendee[] {
  if (!attendees || attendees.length === 0) return [];
  return [...attendees].sort((a, b) => attendeeStatusRank(a.status) - attendeeStatusRank(b.status));
}

function formatAttendeeMarkdown(label: string, status?: string): string {
  const st = (status || '').toUpperCase().trim();
  if (st === 'DECLINED') {
    return `~~${label}~~`;
  }
  if (st === 'TENTATIVE') {
    return `${label} *(Maybe)*`;
  }
  if (st === 'NEEDS-ACTION' || st === '') {
    return `${label} *(No reply)*`;
  }
  return label;
}

function formatAttendeeLine(a: CalendarAttendee): string {
  const name = a.name?.trim() || a.email?.trim() || '';
  const email = a.email?.trim() || '';
  if (!name) return '';
  const label =
    email && name.toLowerCase() !== email.toLowerCase() ? `${name} (${email})` : name;
  return `- ${formatAttendeeMarkdown(label, a.status)}`;
}

function formatAttendeeInline(a: CalendarAttendee): string {
  const name = a.name?.trim() || a.email?.trim() || '';
  if (!name) return '';
  return formatAttendeeMarkdown(name, a.status);
}

function escapeYamlDoubleQuoted(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

export function formatResponseStatusLabel(status?: string): string {
  switch ((status || '').toLowerCase()) {
    case 'accepted':
      return 'Accepted';
    case 'tentative':
      return 'Maybe';
    case 'needs-action':
      return 'No reply';
    case 'declined':
      return 'Declined';
    default:
      return '';
  }
}

function buildPlaceholderValues(
  event: CalendarEvent,
  timeFormat: CalendarTimeFormat
): Record<string, string> {
  const startTime = event.allDay ? 'All day' : formatTimeFromISO(event.start, timeFormat);
  const endTime = event.allDay ? '' : formatTimeFromISO(event.end, timeFormat);
  const timeRange = formatEventTimeRange(event, timeFormat);
  const sortedAttendees = sortAttendeesByParticipation(event.attendees);
  const attendeesInline = sortedAttendees
    .map(formatAttendeeInline)
    .filter(Boolean)
    .join(', ');
  const attendeesList = sortedAttendees
    .map(formatAttendeeLine)
    .filter(Boolean)
    .join('\n');

  return {
    title: event.title || 'Untitled Event',
    date: event.startDate || '',
    start_time: startTime,
    end_time: endTime,
    time: timeRange,
    calendar: event.calendarName || '',
    location: event.location || '',
    organizer: event.organizer || '',
    attendees: attendeesInline,
    attendees_list: attendeesList,
    rsvp: formatResponseStatusLabel(event.responseStatus),
    event_link: event.eventLink || '',
    meeting_link: event.meetingLink || '',
    description: event.description || '',
  };
}

/**
 * Renders a user-configurable Markdown template for a calendar event.
 * Lines that consist solely of a metadata label or YAML key paired with an empty placeholder
 * are omitted cleanly so generated notes have no dangling empty fields.
 */
export function renderEventTemplate(
  event: CalendarEvent,
  template: string,
  timeFormat: CalendarTimeFormat
): string {
  const values = buildPlaceholderValues(event, timeFormat);
  const normalized = (template || DEFAULT_CALENDAR_NOTE_TEMPLATE).replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');

  let inFrontmatter = false;
  const rendered: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === 0 && line.trim() === '---') {
      inFrontmatter = true;
      rendered.push(line);
      continue;
    }
    if (inFrontmatter && line.trim() === '---') {
      inFrontmatter = false;
      rendered.push(line);
      continue;
    }

    // Detect lines with placeholders where EVERY placeholder on the line resolved to empty
    const tokens = Array.from(line.matchAll(/\{\{([a-z_]+)\}\}/g)).map((m) => m[1]);
    if (tokens.length > 0 && tokens.every((key) => !(values[key] ?? '').trim())) {
      const isYamlKeyValue = inFrontmatter && /^[a-zA-Z0-9_-]+:\s*/.test(line);
      const isMetadataBullet = /^\s*[-*]\s+\*\*[^*]+:\*\*\s*/.test(line);
      const isBarePlaceholder = /^\s*\{\{[a-z_]+\}\}\s*$/.test(line);
      if (isYamlKeyValue || isMetadataBullet) {
        continue;
      }
      if (isBarePlaceholder) {
        // Also drop the immediately preceding Markdown heading if it only introduced this empty block
        let prevIdx = rendered.length - 1;
        while (prevIdx >= 0 && rendered[prevIdx].trim() === '') {
          prevIdx--;
        }
        if (prevIdx >= 0 && /^#{2,6}\s+/.test(rendered[prevIdx])) {
          rendered.splice(prevIdx);
        }
        continue;
      }
    }

    const replaced = line.replace(/\{\{([a-z_]+)\}\}/g, (match, key: string) => {
      if (!(key in values)) return match;
      const val = values[key];
      if (inFrontmatter) {
        return escapeYamlDoubleQuoted(val);
      }
      return val;
    });
    rendered.push(replaced);
  }

  // Collapse runs of 3+ blank lines created by omitted sections
  return rendered.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

/**
 * Renders a compact, frontmatter-free Markdown snippet suitable for inserting into
 * an existing note or copying to the clipboard.
 */
export function renderEventSnippet(
  event: CalendarEvent,
  timeFormat: CalendarTimeFormat
): string {
  const timeRange = formatEventTimeRange(event, timeFormat);
  const lines: string[] = [];
  lines.push(`## ${event.title || 'Untitled Event'} (${event.startDate}, ${timeRange})`);

  const metaLines: string[] = [];
  if (event.location) {
    metaLines.push(`- **Location:** ${event.location}`);
  }
  if (event.eventLink) {
    metaLines.push(`- **Event:** [Open in Calendar](${event.eventLink})`);
  }
  if (event.meetingLink) {
    metaLines.push(`- **Meeting Link:** [Join Meeting](${event.meetingLink})`);
  }
  if (event.organizer) {
    metaLines.push(`- **Organizer:** ${event.organizer}`);
  }
  if (event.attendees && event.attendees.length > 0) {
    const names = sortAttendeesByParticipation(event.attendees)
      .map(formatAttendeeInline)
      .filter(Boolean);
    if (names.length > 0) {
      metaLines.push(`- **Attendees:** ${names.join(', ')}`);
    }
  }

  if (metaLines.length > 0) {
    lines.push('');
    lines.push(...metaLines);
  }

  if (event.description) {
    lines.push('');
    lines.push(event.description);
  }

  return lines.join('\n').trim() + '\n';
}

/**
 * Sanitizes a single filename component for cross-platform safety (Linux, macOS, Windows).
 */
export function sanitizeFilenameSegment(raw: string): string {
  let clean = raw
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .trim();

  if (clean.length > 120) {
    clean = clean.slice(0, 120).trim();
  }
  return clean || 'Event Note';
}

/**
 * Computes the workspace-relative Markdown path for an event note based on the
 * configured target folder and filename pattern.
 */
export function buildEventNotePath(
  event: CalendarEvent,
  targetFolder: string,
  filenamePattern: string,
  timeFormat: CalendarTimeFormat
): string {
  const values = buildPlaceholderValues(event, timeFormat);
  const pattern = (filenamePattern || DEFAULT_CALENDAR_FILENAME_PATTERN).trim();

  const rawName = pattern.replace(/\{\{([a-z_]+)\}\}/g, (match, key: string) => {
    if (!(key in values)) return match;
    return values[key];
  });

  // Strip trailing .md before sanitizing so we always finish with a single .md extension
  const withoutExt = rawName.replace(/\.md$/i, '');
  const safeBase = sanitizeFilenameSegment(withoutExt);
  const fileName = `${safeBase}.md`;

  const cleanFolder = (targetFolder || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');

  return cleanFolder ? `${cleanFolder}/${fileName}` : fileName;
}

/**
 * Checks whether a workspace-relative path already exists in the loaded FileNode tree.
 */
export function doesPathExistInTree(root: FileNode | null, relPath: string): boolean {
  if (!root || !relPath) return false;
  const needle = relPath.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();

  const walk = (node: FileNode): boolean => {
    if (!node.isDir && node.path) {
      const normalized = node.path.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
      if (normalized === needle) return true;
    }
    if (node.children) {
      for (const child of node.children) {
        if (walk(child)) return true;
      }
    }
    return false;
  };

  return walk(root);
}

/**
 * Returns true if the calendar event occurs on (or spans across) the given YYYY-MM-DD date.
 */
export function eventOccursOnDate(event: CalendarEvent, dateKey: string): boolean {
  if (!event.startDate || !dateKey) return false;
  const endKey = event.endDate || event.startDate;
  return dateKey >= event.startDate && dateKey <= endKey;
}

export interface MonthGridCell {
  dateKey: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
}

/**
 * Builds a 42-cell (6-week) calendar grid for the given year and 0-indexed month.
 */
export function buildMonthGrid(
  year: number,
  monthZeroBased: number,
  weekStartsOn: CalendarWeekStart
): MonthGridCell[] {
  const firstOfMonth = new Date(year, monthZeroBased, 1);
  const jsDay = firstOfMonth.getDay(); // 0=Sun..6=Sat
  const offset = weekStartsOn === 'monday' ? (jsDay + 6) % 7 : jsDay;

  const gridStart = new Date(year, monthZeroBased, 1 - offset);
  const cells: MonthGridCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    cells.push({
      dateKey: formatLocalDateKey(d),
      dayOfMonth: d.getDate(),
      inCurrentMonth: d.getMonth() === monthZeroBased,
    });
  }
  return cells;
}

export function getWeekdayLabels(weekStartsOn: CalendarWeekStart): string[] {
  return weekStartsOn === 'monday'
    ? ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
    : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
}

/**
 * Returns true if the event has a real non-empty title (filters out blank / legacy untitled blocks).
 */
export function isTitledCalendarEvent(event: CalendarEvent): boolean {
  const title = (event.title || '').trim();
  return title.length > 0 && title.toLowerCase() !== '(untitled event)';
}

export interface DayFocusTarget {
  eventId: string;
  status: 'now' | 'next' | 'recent' | 'first';
}

/**
 * Finds the best event to jump to on a given day:
 * - On today: returns the currently running meeting ('now'), else the next upcoming timed meeting ('next'),
 *   else the most recent timed meeting of today ('recent'), else the first event ('first').
 * - On other days: returns the first timed meeting (or first all-day event) on that day ('first').
 */
export function findDayFocusEvent(
  dayEvents: CalendarEvent[],
  dateKey: string,
  now: Date = new Date()
): DayFocusTarget | null {
  if (!dayEvents || dayEvents.length === 0) return null;

  const todayKey = formatLocalDateKey(now);
  const nowMs = now.getTime();

  if (dateKey === todayKey) {
    const timed = dayEvents.filter((ev) => !ev.allDay);
    let lastPast: CalendarEvent | null = null;

    for (const ev of timed) {
      const startMs = new Date(ev.start).getTime();
      const endMs = new Date(ev.end).getTime();
      if (Number.isNaN(startMs)) continue;
      const effectiveEndMs = !Number.isNaN(endMs) && endMs > startMs ? endMs : startMs + 60_000;

      if (startMs <= nowMs && effectiveEndMs > nowMs) {
        return { eventId: ev.id, status: 'now' };
      }
      if (startMs > nowMs) {
        return { eventId: ev.id, status: 'next' };
      }
      lastPast = ev;
    }

    if (lastPast) {
      return { eventId: lastPast.id, status: 'recent' };
    }
  }

  const firstTimed = dayEvents.find((ev) => !ev.allDay);
  return { eventId: (firstTimed || dayEvents[0]).id, status: 'first' };
}

interface CompiledNoteDatePattern {
  regex: RegExp;
  yearGroup: number;
  monthGroup: number;
  dayGroup: number;
}

/**
 * Compiles a user date-format pattern (using YYYY, MM, DD tokens) into a anchored prefix regex.
 * Returns null if the pattern does not include all three tokens (YYYY, MM, DD).
 */
export function compileNoteDatePattern(pattern: string): CompiledNoteDatePattern | null {
  const trimmed = (pattern || '').trim();
  if (!trimmed) return null;

  let yearGroup = -1;
  let monthGroup = -1;
  let dayGroup = -1;
  let groupIdx = 0;

  let regexSrc = '^(';
  let i = 0;
  while (i < trimmed.length) {
    const restUpper = trimmed.slice(i).toUpperCase();
    if (restUpper.startsWith('YYYY') && yearGroup === -1) {
      groupIdx++;
      yearGroup = groupIdx;
      regexSrc += '(\\d{4})';
      i += 4;
    } else if (restUpper.startsWith('MM') && monthGroup === -1) {
      groupIdx++;
      monthGroup = groupIdx;
      regexSrc += '(\\d{2})';
      i += 2;
    } else if (restUpper.startsWith('DD') && dayGroup === -1) {
      groupIdx++;
      dayGroup = groupIdx;
      regexSrc += '(\\d{2})';
      i += 2;
    } else {
      regexSrc += trimmed[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      i += 1;
    }
  }
  regexSrc += ')(?=$|[^0-9])';

  if (yearGroup === -1 || monthGroup === -1 || dayGroup === -1) {
    return null;
  }

  return {
    regex: new RegExp(regexSrc),
    // Offset by +1 because group 1 is the entire matched date prefix
    yearGroup: yearGroup + 1,
    monthGroup: monthGroup + 1,
    dayGroup: dayGroup + 1,
  };
}

/**
 * Formats a sample date string using a YYYY/MM/DD pattern for Settings preview.
 * Returns null if the pattern is invalid.
 */
export function formatSampleDatePattern(
  pattern: string,
  sample = { year: '2026', month: '12', day: '18' }
): string | null {
  if (!compileNoteDatePattern(pattern)) return null;
  let out = '';
  let usedY = false;
  let usedM = false;
  let usedD = false;
  const trimmed = pattern.trim();
  let i = 0;
  while (i < trimmed.length) {
    const restUpper = trimmed.slice(i).toUpperCase();
    if (restUpper.startsWith('YYYY') && !usedY) {
      out += sample.year;
      usedY = true;
      i += 4;
    } else if (restUpper.startsWith('MM') && !usedM) {
      out += sample.month;
      usedM = true;
      i += 2;
    } else if (restUpper.startsWith('DD') && !usedD) {
      out += sample.day;
      usedD = true;
      i += 2;
    } else {
      out += trimmed[i];
      i += 1;
    }
  }
  return out;
}

/**
 * Parses a date-prefixed Markdown filename stem using a compiled date pattern.
 */
export function parseDatedNoteFilename(
  fileName: string,
  dateFormat: string
): { dateKey: string; title: string } | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.excalidraw.md')) return null;
  const extMatch = fileName.match(/\.(md|markdown)$/i);
  if (!extMatch) return null;

  const compiled = compileNoteDatePattern(dateFormat);
  if (!compiled) return null;

  const stem = fileName.slice(0, fileName.length - extMatch[0].length);
  const m = compiled.regex.exec(stem);
  if (!m) return null;

  const year = Number(m[compiled.yearGroup]);
  const month = Number(m[compiled.monthGroup]);
  const day = Number(m[compiled.dayGroup]);
  if (year < 1900 || year > 2199 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  // Reject impossible calendar dates like 2026-02-31
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return null;
  }

  const matchedPrefix = m[1];
  const remainder = stem.slice(matchedPrefix.length).replace(/^[\s._\-–—:|]+/, '').trim();
  const dateKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  return {
    dateKey,
    title: remainder || matchedPrefix,
  };
}

/**
 * Scans the workspace FileNode tree for Markdown notes whose filenames start with a date
 * matching the configured dateFormat.
 */
export function extractDatedNotesFromTree(
  root: FileNode | null,
  dateFormat: string
): DatedCalendarNote[] {
  if (!root) return [];
  if (!compileNoteDatePattern(dateFormat)) return [];

  const results: DatedCalendarNote[] = [];

  const walk = (node: FileNode) => {
    if (!node.isDir && node.path && node.name) {
      const parsed = parseDatedNoteFilename(node.name, dateFormat);
      if (parsed) {
        const normalizedPath = node.path.replace(/\\/g, '/').replace(/^\/+/, '');
        const lastSlash = normalizedPath.lastIndexOf('/');
        const folder = lastSlash > 0 ? normalizedPath.slice(0, lastSlash) : '';
        results.push({
          path: normalizedPath,
          name: node.name,
          title: parsed.title,
          folder,
          dateKey: parsed.dateKey,
        });
      }
    }
    if (node.children) {
      for (const child of node.children) {
        walk(child);
      }
    }
  };

  walk(root);

  results.sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
    const titleCmp = a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    if (titleCmp !== 0) return titleCmp;
    return a.path.localeCompare(b.path);
  });

  return results;
}
