package calendar

import "github.com/sasch/agy-md-editor/internal/config"

// Source aliases the persisted calendar source configuration.
type Source = config.CalendarSource

// Attendee represents a meeting participant from an iCal ATTENDEE property.
type Attendee struct {
	Name   string `json:"name"`
	Email  string `json:"email"`
	Status string `json:"status"`
	Role   string `json:"role"`
}

// CalendarEvent is a single concrete event occurrence ready for display in the UI.
type CalendarEvent struct {
	ID            string     `json:"id"`
	UID           string     `json:"uid"`
	CalendarID    string     `json:"calendarId"`
	CalendarName  string     `json:"calendarName"`
	CalendarColor string     `json:"calendarColor"`
	Title         string     `json:"title"`
	Start         string     `json:"start"`
	End           string     `json:"end"`
	StartDate     string     `json:"startDate"`
	EndDate       string     `json:"endDate"`
	AllDay        bool       `json:"allDay"`
	Location      string     `json:"location"`
	Organizer     string     `json:"organizer"`
	Attendees     []Attendee `json:"attendees"`
	Description    string     `json:"description"`
	MeetingLink    string     `json:"meetingLink"`
	EventLink      string     `json:"eventLink"`
	Status         string     `json:"status"`
	ResponseStatus string     `json:"responseStatus"` // "accepted", "tentative", "needs-action", "declined", or ""
	IsRecurring    bool       `json:"isRecurring"`
}

// FeedStatus reports sync health and cache status for a single calendar source.
type FeedStatus struct {
	CalendarID string `json:"calendarId"`
	LastSynced string `json:"lastSynced"`
	Error      string `json:"error"`
	EventCount int    `json:"eventCount"`
	FromCache  bool   `json:"fromCache"`
}

// SyncResult bundles expanded events across all enabled calendars with per-feed statuses.
type SyncResult struct {
	Events   []CalendarEvent `json:"events"`
	Statuses []FeedStatus    `json:"statuses"`
	SyncedAt string          `json:"syncedAt"`
}
