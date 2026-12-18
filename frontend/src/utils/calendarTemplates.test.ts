import { describe, it, expect } from 'vitest';
import { CalendarEvent } from '../types/calendar';
import {
  DEFAULT_CALENDAR_NOTE_TEMPLATE,
  buildEventNotePath,
  buildMonthGrid,
  doesPathExistInTree,
  eventOccursOnDate,
  extractDatedNotesFromTree,
  findDayFocusEvent,
  formatResponseStatusLabel,
  formatSampleDatePattern,
  isTitledCalendarEvent,
  parseDatedNoteFilename,
  renderEventSnippet,
  renderEventTemplate,
  sanitizeFilenameSegment,
  sortAttendeesByParticipation,
} from './calendarTemplates';

const sampleEvent: CalendarEvent = {
  id: 'work::evt-1::1797411600',
  uid: 'evt-1',
  calendarId: 'work',
  calendarName: 'Work',
  calendarColor: '#3b82f6',
  title: 'Q4 Roadmap / Sync: Core',
  start: '2026-12-16T10:00:00+01:00',
  end: '2026-12-16T11:30:00+01:00',
  startDate: '2026-12-16',
  endDate: '2026-12-16',
  allDay: false,
  location: 'Room 3B',
  organizer: 'Alice Meyer <alice@example.com>',
  attendees: [
    { name: 'Bob Schmidt', email: 'bob@example.com', status: 'ACCEPTED', role: 'REQ-PARTICIPANT' },
    { name: 'Carol Lee', email: 'carol@example.com', status: 'TENTATIVE', role: 'OPT-PARTICIPANT' },
  ],
  description: 'Review Q4 milestones.',
  meetingLink: 'https://teams.microsoft.com/l/meetup-join/abc',
  eventLink: 'https://calendar.google.com/calendar/event?eid=YWJjMTIz',
  status: 'CONFIRMED',
  isRecurring: false,
};

describe('calendarTemplates', () => {
  it('renders full template with YAML frontmatter and populated fields', () => {
    const out = renderEventTemplate(sampleEvent, DEFAULT_CALENDAR_NOTE_TEMPLATE, '24h');
    expect(out).toContain('title: "Q4 Roadmap / Sync: Core"');
    expect(out).toContain('date: 2026-12-16');
    expect(out).toContain('calendar: "Work"');
    expect(out).toContain('- **Location:** Room 3B');
    expect(out).toContain('- **Event:** [Open in Calendar](https://calendar.google.com/calendar/event?eid=YWJjMTIz)');
    expect(out).toContain('- **Meeting Link:** [Join Meeting](https://teams.microsoft.com/l/meetup-join/abc)');
    expect(out).toContain('- Bob Schmidt (bob@example.com)');
    expect(out).toContain('Review Q4 milestones.');
    expect(out).toContain('## Notes');
    expect(out).toContain('## Action Items');
  });

  it('cleanly omits empty metadata lines and empty sections', () => {
    const minimalEvent: CalendarEvent = {
      ...sampleEvent,
      location: '',
      organizer: '',
      attendees: [],
      description: '',
      meetingLink: '',
      eventLink: '',
    };
    const out = renderEventTemplate(minimalEvent, DEFAULT_CALENDAR_NOTE_TEMPLATE, '24h');
    expect(out).not.toContain('location:');
    expect(out).not.toContain('- **Location:**');
    expect(out).not.toContain('- **Event:**');
    expect(out).not.toContain('- **Meeting Link:**');
    expect(out).not.toContain('## Attendees');
    expect(out).not.toContain('## Description');
    expect(out).toContain('## Notes');
  });

  it('renders a clean frontmatter-free snippet for insertion/clipboard', () => {
    const snippet = renderEventSnippet(sampleEvent, '24h');
    expect(snippet.startsWith('## Q4 Roadmap / Sync: Core (2026-12-16,')).toBe(true);
    expect(snippet).not.toContain('---');
    expect(snippet).not.toContain('- **Calendar:**');
    expect(snippet).toContain('- **Event:** [Open in Calendar](https://calendar.google.com/calendar/event?eid=YWJjMTIz)');
    expect(snippet).toContain('- **Attendees:** Bob Schmidt, Carol Lee *(Maybe)*');
    expect(snippet).toContain('Review Q4 milestones.');

    const bareEvent: CalendarEvent = {
      ...sampleEvent,
      location: '',
      meetingLink: '',
      eventLink: '',
      organizer: '',
      attendees: [],
      description: 'Quick notes only.',
    };
    const bareSnippet = renderEventSnippet(bareEvent, '24h');
    expect(bareSnippet).not.toContain('\n\n\n');
    expect(bareSnippet).toContain('Quick notes only.');
  });

  it('sanitizes filenames and joins folder cleanly', () => {
    expect(sanitizeFilenameSegment('A/B:C*D?E"F<G>H|I')).toBe('A B C D E F G H I');
    const path = buildEventNotePath(sampleEvent, '/Meetings/2026/', '{{date}} - {{title}}.md', '24h');
    expect(path).toBe('Meetings/2026/2026-12-16 - Q4 Roadmap Sync Core.md');
  });

  it('detects existing note paths in workspace tree', () => {
    const tree = {
      name: 'vault',
      path: '',
      isDir: true,
      children: [
        {
          name: 'Meetings',
          path: 'Meetings',
          isDir: true,
          children: [
            {
              name: '2026-12-16 - Q4 Roadmap Sync Core.md',
              path: 'Meetings/2026-12-16 - Q4 Roadmap Sync Core.md',
              isDir: false,
            },
          ],
        },
      ],
    };
    expect(doesPathExistInTree(tree, 'Meetings/2026-12-16 - Q4 Roadmap Sync Core.md')).toBe(true);
    expect(doesPathExistInTree(tree, 'Meetings/Other.md')).toBe(false);
  });

  it('checks multi-day event date spans and builds Monday-first month grid', () => {
    const multiDay: CalendarEvent = {
      ...sampleEvent,
      allDay: true,
      startDate: '2026-12-16',
      endDate: '2026-12-18',
    };
    expect(eventOccursOnDate(multiDay, '2026-12-15')).toBe(false);
    expect(eventOccursOnDate(multiDay, '2026-12-16')).toBe(true);
    expect(eventOccursOnDate(multiDay, '2026-12-17')).toBe(true);
    expect(eventOccursOnDate(multiDay, '2026-12-18')).toBe(true);
    expect(eventOccursOnDate(multiDay, '2026-12-19')).toBe(false);

    // December 2026 starts on a Tuesday -> Monday-first grid starts on Nov 30, 2026
    const grid = buildMonthGrid(2026, 11, 'monday');
    expect(grid).toHaveLength(42);
    expect(grid[0].dateKey).toBe('2026-11-30');
    expect(grid[1].dateKey).toBe('2026-12-01');
    expect(grid[1].inCurrentMonth).toBe(true);
  });

  it('filters out untitled and blank events', () => {
    expect(isTitledCalendarEvent(sampleEvent)).toBe(true);
    expect(isTitledCalendarEvent({ ...sampleEvent, title: '' })).toBe(false);
    expect(isTitledCalendarEvent({ ...sampleEvent, title: '   ' })).toBe(false);
    expect(isTitledCalendarEvent({ ...sampleEvent, title: '(Untitled Event)' })).toBe(false);
  });

  it('finds current, next, or most recent meeting on today and first timed meeting on other days', () => {
    const mk = (id: string, start: string, end: string, allDay = false): CalendarEvent => ({
      ...sampleEvent,
      id,
      start,
      end,
      allDay,
      startDate: '2026-12-16',
      endDate: '2026-12-16',
    });

    const dayItems = [
      mk('allday', '2026-12-16T00:00:00', '2026-12-17T00:00:00', true),
      mk('morning', '2026-12-16T09:00:00', '2026-12-16T10:00:00'),
      mk('midday', '2026-12-16T14:00:00', '2026-12-16T15:00:00'),
      mk('late', '2026-12-16T16:30:00', '2026-12-16T17:00:00'),
    ];

    // Currently in progress at 14:30 -> 'midday' ('now')
    expect(findDayFocusEvent(dayItems, '2026-12-16', new Date(2026, 11, 16, 14, 30))).toEqual({
      eventId: 'midday',
      status: 'now',
    });

    // Between meetings at 15:15 -> 'late' ('next')
    expect(findDayFocusEvent(dayItems, '2026-12-16', new Date(2026, 11, 16, 15, 15))).toEqual({
      eventId: 'late',
      status: 'next',
    });

    // After all meetings at 19:00 -> 'late' ('recent')
    expect(findDayFocusEvent(dayItems, '2026-12-16', new Date(2026, 11, 16, 19, 0))).toEqual({
      eventId: 'late',
      status: 'recent',
    });

    // Viewing a different day (not today) -> first timed meeting ('morning')
    expect(findDayFocusEvent(dayItems, '2026-12-16', new Date(2026, 11, 15, 14, 30))).toEqual({
      eventId: 'morning',
      status: 'first',
    });
  });

  it('formats RSVP response status labels and renders {{rsvp}} placeholder', () => {
    expect(formatResponseStatusLabel('accepted')).toBe('Accepted');
    expect(formatResponseStatusLabel('tentative')).toBe('Maybe');
    expect(formatResponseStatusLabel('needs-action')).toBe('No reply');
    expect(formatResponseStatusLabel('declined')).toBe('Declined');
    expect(formatResponseStatusLabel('')).toBe('');

    const out = renderEventTemplate(
      { ...sampleEvent, responseStatus: 'tentative' },
      '# {{title}}\n- **RSVP:** {{rsvp}}\n',
      '24h'
    );
    expect(out).toContain('- **RSVP:** Maybe');
  });

  it('sorts attendees by participation and strikes through declined attendees in notes and snippets', () => {
    const mixedEvent: CalendarEvent = {
      ...sampleEvent,
      attendees: [
        { name: 'Jane Declined', email: 'jane@example.com', status: 'DECLINED', role: 'REQ-PARTICIPANT' },
        { name: 'Max Pending', email: 'max@example.com', status: 'NEEDS-ACTION', role: 'REQ-PARTICIPANT' },
        { name: 'Carol Maybe', email: 'carol@example.com', status: 'TENTATIVE', role: 'OPT-PARTICIPANT' },
        { name: 'Bob Accepted', email: 'bob@example.com', status: 'ACCEPTED', role: 'REQ-PARTICIPANT' },
      ],
    };

    const sorted = sortAttendeesByParticipation(mixedEvent.attendees);
    expect(sorted.map((a) => a.name)).toEqual([
      'Bob Accepted',
      'Carol Maybe',
      'Max Pending',
      'Jane Declined',
    ]);

    const note = renderEventTemplate(mixedEvent, '{{attendees_list}}', '24h');
    expect(note.trim()).toBe(
      [
        '- Bob Accepted (bob@example.com)',
        '- Carol Maybe (carol@example.com) *(Maybe)*',
        '- Max Pending (max@example.com) *(No reply)*',
        '- ~~Jane Declined (jane@example.com)~~',
      ].join('\n')
    );

    const snippet = renderEventSnippet(mixedEvent, '24h');
    expect(snippet).toContain(
      '- **Attendees:** Bob Accepted, Carol Maybe *(Maybe)*, Max Pending *(No reply)*, ~~Jane Declined~~'
    );
  });

  it('parses date-prefixed Markdown filenames across presets and custom formats', () => {
    expect(parseDatedNoteFilename('2026-12-18 - Sprint Review.md', 'YYYY-MM-DD')).toEqual({
      dateKey: '2026-12-18',
      title: 'Sprint Review',
    });
    expect(parseDatedNoteFilename('2026-12-18_Friday.md', 'YYYY-MM-DD')).toEqual({
      dateKey: '2026-12-18',
      title: 'Friday',
    });
    expect(parseDatedNoteFilename('2026-12-18.md', 'YYYY-MM-DD')).toEqual({
      dateKey: '2026-12-18',
      title: '2026-12-18',
    });
    expect(parseDatedNoteFilename('18.12.2026 Protokoll.markdown', 'DD.MM.YYYY')).toEqual({
      dateKey: '2026-12-18',
      title: 'Protokoll',
    });
    expect(parseDatedNoteFilename('20261218_Standup.md', 'YYYYMMDD')).toEqual({
      dateKey: '2026-12-18',
      title: 'Standup',
    });

    // Reject impossible dates, trailing digits, non-markdown, and excalidraw files
    expect(parseDatedNoteFilename('2026-02-31 - Invalid.md', 'YYYY-MM-DD')).toBeNull();
    expect(parseDatedNoteFilename('2026121899.md', 'YYYYMMDD')).toBeNull();
    expect(parseDatedNoteFilename('2026-12-18 - Sketch.excalidraw.md', 'YYYY-MM-DD')).toBeNull();
    expect(parseDatedNoteFilename('2026-12-18 - Image.png', 'YYYY-MM-DD')).toBeNull();

    // Sample preview helper
    expect(formatSampleDatePattern('DD.MM.YYYY')).toBe('18.12.2026');
    expect(formatSampleDatePattern('YYYY-MM')).toBeNull();
  });

  it('extracts and sorts dated notes from workspace tree', () => {
    const tree = {
      name: 'vault',
      path: '',
      isDir: true,
      children: [
        {
          name: '00_Inbox',
          path: '00_Inbox',
          isDir: true,
          children: [
            { name: '2026-12-18_Friday.md', path: '00_Inbox/2026-12-18_Friday.md', isDir: false },
            { name: 'README.md', path: '00_Inbox/README.md', isDir: false },
          ],
        },
        {
          name: 'Meetings',
          path: 'Meetings',
          isDir: true,
          children: [
            {
              name: '2026-12-16 - Kickoff.md',
              path: 'Meetings/2026-12-16 - Kickoff.md',
              isDir: false,
            },
            {
              name: '2026-12-18 - Alpha Review.md',
              path: 'Meetings/2026-12-18 - Alpha Review.md',
              isDir: false,
            },
          ],
        },
      ],
    };

    const notes = extractDatedNotesFromTree(tree, 'YYYY-MM-DD');
    expect(notes).toEqual([
      {
        path: 'Meetings/2026-12-16 - Kickoff.md',
        name: '2026-12-16 - Kickoff.md',
        title: 'Kickoff',
        folder: 'Meetings',
        dateKey: '2026-12-16',
      },
      {
        path: 'Meetings/2026-12-18 - Alpha Review.md',
        name: '2026-12-18 - Alpha Review.md',
        title: 'Alpha Review',
        folder: 'Meetings',
        dateKey: '2026-12-18',
      },
      {
        path: '00_Inbox/2026-12-18_Friday.md',
        name: '2026-12-18_Friday.md',
        title: 'Friday',
        folder: '00_Inbox',
        dateKey: '2026-12-18',
      },
    ]);
  });
});
