export interface CalendarSource {
  id: string;
  name: string;
  kind: 'url' | 'file';
  location: string;
  color: string;
  enabled: boolean;
  email?: string;
}

export type CalendarResponseStatus = 'accepted' | 'tentative' | 'needs-action' | 'declined' | '';

export interface CalendarAttendee {
  name: string;
  email: string;
  status: string;
  role: string;
}

export interface CalendarEvent {
  id: string;
  uid: string;
  calendarId: string;
  calendarName: string;
  calendarColor: string;
  title: string;
  start: string;
  end: string;
  startDate: string;
  endDate: string;
  allDay: boolean;
  location: string;
  organizer: string;
  attendees: CalendarAttendee[];
  description: string;
  meetingLink: string;
  eventLink?: string;
  status: string;
  responseStatus?: CalendarResponseStatus;
  isRecurring: boolean;
}

export interface FeedStatus {
  calendarId: string;
  lastSynced: string;
  error: string;
  eventCount: number;
  fromCache: boolean;
}

export interface CalendarSyncResult {
  events: CalendarEvent[];
  statuses: FeedStatus[];
  syncedAt: string;
}

export interface CalendarNoteResult {
  path: string;
  created: boolean;
}

export type CalendarWeekStart = 'monday' | 'sunday';
export type CalendarTimeFormat = '24h' | '12h';

export interface DatedCalendarNote {
  path: string;
  name: string;
  title: string;
  folder: string;
  dateKey: string;
}
