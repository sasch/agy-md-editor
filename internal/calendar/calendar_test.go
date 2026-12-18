package calendar

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestParseICSBasicAndCleanup(t *testing.T) {
	berlin, err := time.LoadLocation("Europe/Berlin")
	if err != nil {
		t.Fatalf("load Berlin tz: %v", err)
	}

	ics := strings.Join([]string{
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"PRODID:-//Test//Test//EN",
		"BEGIN:VEVENT",
		"UID:evt-1@example.com",
		"DTSTART;TZID=W. Europe Standard Time:20261216T100000",
		"DTEND;TZID=W. Europe Standard Time:20261216T110000",
		"SUMMARY:Sprint Planning\\, Q4",
		"LOCATION:Room 3B / Microsoft Teams",
		"ORGANIZER;CN=\"Alice Meyer\":mailto:alice@example.com",
		"ATTENDEE;CN=\"Bob Schmidt\";PARTSTAT=ACCEPTED:mailto:bob@example.com",
		"ATTENDEE;CN=\"Room Berlin\";CUTYPE=ROOM:mailto:room@example.com",
		"DESCRIPTION:Discuss roadmap & priorities.\\n\\n___________________________",
		" _____________________________________________________\\nMicrosoft Teams Nee",
		" d help?\\nJoin the meeting now: https://teams.microsoft.com/l/meetup-join/1",
		" 9%3ameeting_abc123/0?context=xyz\\nMeeting ID: 123 456",
		"BEGIN:VALARM",
		"ACTION:DISPLAY",
		"DESCRIPTION:Reminder should NOT overwrite event description!",
		"SUMMARY:Alarm summary should NOT overwrite event title!",
		"TRIGGER:-PT15M",
		"END:VALARM",
		"END:VEVENT",
		"BEGIN:VEVENT",
		"UID:evt-cancelled@example.com",
		"DTSTART:20261216T130000Z",
		"DTEND:20261216T140000Z",
		"SUMMARY:Cancelled Sync",
		"STATUS:CANCELLED",
		"END:VEVENT",
		"BEGIN:VEVENT",
		"UID:evt-untitled@example.com",
		"DTSTART:20261216T140000Z",
		"DTEND:20261216T150000Z",
		"SUMMARY:   ",
		"END:VEVENT",
		"BEGIN:VEVENT",
		"UID:evt-nosummary@example.com",
		"DTSTART:20261216T150000Z",
		"DTEND:20261216T160000Z",
		"END:VEVENT",
		"BEGIN:VEVENT",
		"UID:evt-allday@example.com",
		"DTSTART;VALUE=DATE:20261216",
		"DTEND;VALUE=DATE:20261219",
		"SUMMARY:Company Offsite",
		"END:VEVENT",
		"END:VCALENDAR",
	}, "\r\n")

	src := Source{ID: "work", Name: "Work", Kind: "url", Color: "#3b82f6", Enabled: true}
	rangeStart := time.Date(2026, 12, 1, 0, 0, 0, 0, berlin)
	rangeEnd := time.Date(2026, 12, 31, 23, 59, 59, 0, berlin)

	events, err := ParseICS(ics, src, rangeStart, rangeEnd, berlin)
	if err != nil {
		t.Fatalf("ParseICS: %v", err)
	}
	if len(events) != 2 {
		t.Fatalf("expected 2 active events (cancelled skipped), got %d: %+v", len(events), events)
	}

	// All-day event sorts first on same day
	offsite := events[0]
	if !offsite.AllDay || offsite.StartDate != "2026-12-16" || offsite.EndDate != "2026-12-18" {
		t.Fatalf("unexpected all-day event dates: %+v", offsite)
	}

	sprint := events[1]
	if sprint.Title != "Sprint Planning, Q4" {
		t.Fatalf("unexpected title: %q", sprint.Title)
	}
	if sprint.Organizer != "Alice Meyer <alice@example.com>" {
		t.Fatalf("unexpected organizer: %q", sprint.Organizer)
	}
	if len(sprint.Attendees) != 1 || sprint.Attendees[0].Name != "Bob Schmidt" {
		t.Fatalf("expected 1 human attendee (room skipped), got %+v", sprint.Attendees)
	}
	if !strings.HasPrefix(sprint.MeetingLink, "https://teams.microsoft.com/l/meetup-join/") {
		t.Fatalf("expected extracted Teams link, got %q", sprint.MeetingLink)
	}
	if sprint.Description != "Discuss roadmap & priorities." {
		t.Fatalf("expected cleaned description without Teams footer or VALARM text, got %q", sprint.Description)
	}
}

func TestParseICSRecurrenceExDateAndOverride(t *testing.T) {
	berlin, _ := time.LoadLocation("Europe/Berlin")

	ics := strings.Join([]string{
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"BEGIN:VEVENT",
		"UID:standup@example.com",
		"DTSTART;TZID=Europe/Berlin:20261207T093000",
		"DTEND;TZID=Europe/Berlin:20261207T094500",
		"RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6",
		"EXDATE;TZID=Europe/Berlin:20261209T093000",
		"SUMMARY:Daily Standup",
		"END:VEVENT",
		// Override Dec 11 to 11:00 with new title
		"BEGIN:VEVENT",
		"UID:standup@example.com",
		"RECURRENCE-ID;TZID=Europe/Berlin:20261211T093000",
		"DTSTART;TZID=Europe/Berlin:20261211T110000",
		"DTEND;TZID=Europe/Berlin:20261211T113000",
		"SUMMARY:Standup (Rescheduled)",
		"END:VEVENT",
		// Cancel Dec 14 via RECURRENCE-ID + STATUS:CANCELLED
		"BEGIN:VEVENT",
		"UID:standup@example.com",
		"RECURRENCE-ID;TZID=Europe/Berlin:20261214T093000",
		"DTSTART;TZID=Europe/Berlin:20261214T093000",
		"DTEND;TZID=Europe/Berlin:20261214T094500",
		"SUMMARY:Daily Standup",
		"STATUS:CANCELLED",
		"END:VEVENT",
		"END:VCALENDAR",
	}, "\n")

	src := Source{ID: "team", Name: "Team", Kind: "url", Color: "#10b981", Enabled: true}
	rangeStart := time.Date(2026, 12, 1, 0, 0, 0, 0, berlin)
	rangeEnd := time.Date(2026, 12, 31, 23, 59, 59, 0, berlin)

	events, err := ParseICS(ics, src, rangeStart, rangeEnd, berlin)
	if err != nil {
		t.Fatalf("ParseICS: %v", err)
	}

	// Original 6 occurrences: Dec 7 (Mon), Dec 9 (Wed - EXDATE), Dec 11 (Fri - Overridden),
	// Dec 14 (Mon - Cancelled override), Dec 16 (Wed), Dec 18 (Fri)
	// Remaining expected: Dec 7, Dec 11 (Rescheduled), Dec 16, Dec 18 -> 4 events
	if len(events) != 4 {
		t.Fatalf("expected 4 occurrences, got %d: %+v", len(events), events)
	}

	wantDates := []string{"2026-12-07", "2026-12-11", "2026-12-16", "2026-12-18"}
	for i, want := range wantDates {
		if events[i].StartDate != want {
			t.Fatalf("event[%d].StartDate = %s, want %s", i, events[i].StartDate, want)
		}
	}
	if events[1].Title != "Standup (Rescheduled)" {
		t.Fatalf("expected overridden title on Dec 11, got %q", events[1].Title)
	}
	if !strings.Contains(events[1].Start, "T11:00:00") {
		t.Fatalf("expected overridden 11:00 start time, got %q", events[1].Start)
	}
}

func TestMonthlyByDayAndNegativeMonthDay(t *testing.T) {
	utc := time.UTC
	ics := strings.Join([]string{
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"BEGIN:VEVENT",
		"UID:monthly-ord@example.com",
		"DTSTART:20260101T140000Z",
		"DTEND:20260101T150000Z",
		"RRULE:FREQ=MONTHLY;BYDAY=2TU",
		"SUMMARY:Second Tuesday Review",
		"END:VEVENT",
		"BEGIN:VEVENT",
		"UID:monthly-last@example.com",
		"DTSTART:20260131T160000Z",
		"DTEND:20260131T170000Z",
		"RRULE:FREQ=MONTHLY;BYMONTHDAY=-1",
		"SUMMARY:Month-End Close",
		"END:VEVENT",
		"END:VCALENDAR",
	}, "\n")

	src := Source{ID: "ops", Name: "Ops", Kind: "url", Color: "#f59e0b", Enabled: true}
	rangeStart := time.Date(2026, 2, 1, 0, 0, 0, 0, utc)
	rangeEnd := time.Date(2026, 2, 28, 23, 59, 59, 0, utc)

	events, err := ParseICS(ics, src, rangeStart, rangeEnd, utc)
	if err != nil {
		t.Fatalf("ParseICS: %v", err)
	}
	if len(events) != 2 {
		t.Fatalf("expected 2 Feb occurrences, got %d: %+v", len(events), events)
	}
	// Feb 2026: 1st is Sunday -> 1st Tuesday is Feb 3, 2nd Tuesday is Feb 10
	if events[0].StartDate != "2026-02-10" {
		t.Fatalf("expected 2nd Tuesday Feb 10, got %s", events[0].StartDate)
	}
	// Last day of Feb 2026 is Feb 28
	if events[1].StartDate != "2026-02-28" {
		t.Fatalf("expected last day Feb 28, got %s", events[1].StartDate)
	}
}

func TestCleanDescriptionHTMLAndZoomGoogle(t *testing.T) {
	rawHTML := `<p>Agenda:</p><ul><li>Review Q4 KPIs</li><li>Budget sign-off</li></ul>` +
		`<p>Join Zoom Meeting<br>https://acme.zoom.us/j/987654321?pwd=abc<br>Meeting ID: 987 654 321</p>`
	link := ExtractMeetingLink(rawHTML)
	if link != "https://acme.zoom.us/j/987654321?pwd=abc" {
		t.Fatalf("unexpected Zoom link: %q", link)
	}
	cleaned := CleanDescription(rawHTML)
	if !strings.Contains(cleaned, "Agenda:") || !strings.Contains(cleaned, "- Review Q4 KPIs") {
		t.Fatalf("expected agenda bullets preserved, got %q", cleaned)
	}
	if strings.Contains(cleaned, "Meeting ID:") {
		t.Fatalf("expected Zoom footer stripped, got %q", cleaned)
	}

	germanMeet := "Projekt-Update besprechen.\n\nÜber Google Meet teilnehmen: <https://meet.google.com/vxv-amck-xxi>Oder telefonisch: (DE) +49 40 8081617575 PIN: 288699918#\nWeitere Telefonnummern: <https://tel.meet/vxv-amck-xxi?pin=2060676723803&hs=7>\n\nWeitere Informationen zu Meet: <https://support.google.com/a/users/answer/9282720>"
	meetLink := ExtractMeetingLink(germanMeet)
	if meetLink != "https://meet.google.com/vxv-amck-xxi" {
		t.Fatalf("expected Google Meet link extracted, got %q", meetLink)
	}
	cleanedMeet := CleanDescription(germanMeet)
	if cleanedMeet != "Projekt-Update besprechen." {
		t.Fatalf("expected German Google Meet boilerplate stripped completely, got %q", cleanedMeet)
	}

	onlyGermanMeet := "Über Google Meet teilnehmen: <https://meet.google.com/vxv-amck-xxi>Oder telefonisch: (DE) +49 40 8081617575 PIN: 288699918#\nWeitere Telefonnummern: <https://tel.meet/vxv-amck-xxi?pin=2060676723803&hs=7>\n\nWeitere Informationen zu Meet: <https://support.google.com/a/users/answer/9282720>"
	if got := CleanDescription(onlyGermanMeet); got != "" {
		t.Fatalf("expected pure Google Meet boilerplate to clean to empty string, got %q", got)
	}
}

func TestManagerSyncDiskCacheAndOfflineFallback(t *testing.T) {
	icsPayload := strings.Join([]string{
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"BEGIN:VEVENT",
		"UID:remote-1@example.com",
		"DTSTART:20261216T150000Z",
		"DTEND:20261216T160000Z",
		"SUMMARY:Architecture Sync",
		"END:VEVENT",
		"END:VCALENDAR",
	}, "\n")

	failServer := false
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if failServer {
			http.Error(w, "offline", http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "text/calendar")
		_, _ = w.Write([]byte(icsPayload))
	}))
	defer srv.Close()

	// Also create a local .ics file
	localPath := filepath.Join(t.TempDir(), "local.ics")
	localICS := "BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nUID:local-1\nDTSTART:20261216T090000Z\nDTEND:20261216T100000Z\nSUMMARY:Local Review\nEND:VEVENT\nEND:VCALENDAR\n"
	if err := os.WriteFile(localPath, []byte(localICS), 0644); err != nil {
		t.Fatal(err)
	}

	mgr := NewManagerWithDir(t.TempDir())
	mgr.displayLoc = time.UTC

	sources := []Source{
		{ID: "remote", Name: "Remote", Kind: "url", Location: srv.URL, Color: "#3b82f6", Enabled: true},
		{ID: "local", Name: "Local", Kind: "file", Location: localPath, Color: "#10b981", Enabled: true},
	}
	start := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	end := time.Date(2026, 12, 31, 23, 59, 59, 0, time.UTC)

	res := mgr.Sync(context.Background(), sources, start, end)
	if len(res.Events) != 2 {
		t.Fatalf("expected 2 synced events, got %d", len(res.Events))
	}
	if res.Statuses[0].Error != "" || res.Statuses[0].FromCache {
		t.Fatalf("expected fresh remote sync, got %+v", res.Statuses[0])
	}

	// Simulate offline: remote server fails, manager should return cached event AND report error
	failServer = true
	offlineRes := mgr.Sync(context.Background(), sources, start, end)
	if len(offlineRes.Events) != 2 {
		t.Fatalf("expected 2 events using offline cache fallback, got %d", len(offlineRes.Events))
	}
	if offlineRes.Statuses[0].Error == "" || !offlineRes.Statuses[0].FromCache {
		t.Fatalf("expected error + FromCache=true on offline fallback, got %+v", offlineRes.Statuses[0])
	}

	// LoadCached should serve both without touching network
	cachedRes := mgr.LoadCached(sources, start, end)
	if len(cachedRes.Events) != 2 || !cachedRes.Statuses[0].FromCache {
		t.Fatalf("expected cached load to return 2 events, got %+v", cachedRes)
	}
}

func TestNormalizeFeedURL(t *testing.T) {
	got, err := NormalizeFeedURL("webcal://calendar.example.com/feed.ics")
	if err != nil || got != "https://calendar.example.com/feed.ics" {
		t.Fatalf("webcal normalize = (%q, %v)", got, err)
	}
	if _, err := NormalizeFeedURL("file:///etc/passwd"); err == nil {
		t.Fatalf("expected file:// scheme to be rejected for remote feed URL")
	}
}

func TestManagerConditionalETagAndErrorRedaction(t *testing.T) {
	icsPayload := "BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nUID:etag-1\nDTSTART:20261216T100000Z\nDTEND:20261216T110000Z\nSUMMARY:ETag Event\nEND:VEVENT\nEND:VCALENDAR\n"

	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.Header.Get("If-None-Match") == `"v1-etag"` {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		w.Header().Set("ETag", `"v1-etag"`)
		w.Header().Set("Content-Type", "text/calendar")
		_, _ = w.Write([]byte(icsPayload))
	}))
	defer srv.Close()

	mgr := NewManagerWithDir(t.TempDir())
	mgr.displayLoc = time.UTC

	sources := []Source{
		{ID: "etag-cal", Name: "Work", Kind: "url", Location: srv.URL + "/private-supersecret123/basic.ics", Color: "#3b82f6", Enabled: true},
	}
	start := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	end := time.Date(2026, 12, 31, 23, 59, 59, 0, time.UTC)

	res1 := mgr.Sync(context.Background(), sources, start, end)
	if len(res1.Events) != 1 || res1.Statuses[0].Error != "" {
		t.Fatalf("first sync failed: %+v", res1)
	}

	// Second sync should receive 304 Not Modified and still return the cached event cleanly
	res2 := mgr.Sync(context.Background(), sources, start, end)
	if len(res2.Events) != 1 || res2.Statuses[0].Error != "" || calls != 2 {
		t.Fatalf("304 conditional sync failed (calls=%d): %+v", calls, res2)
	}

	// Verify timeout errors redact the private token from the URL
	slowSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(200 * time.Millisecond)
		w.WriteHeader(http.StatusOK)
	}))
	defer slowSrv.Close()

	mgr.httpClient.Timeout = 40 * time.Millisecond
	_, err := mgr.FetchRemoteICS(context.Background(), slowSrv.URL+"/calendar/ical/user%40corp.com/private-deadbeef1234/basic.ics")
	if err == nil {
		t.Fatalf("expected timeout error")
	}
	if strings.Contains(err.Error(), "deadbeef1234") || strings.Contains(err.Error(), "private-") {
		t.Fatalf("error leaked secret calendar token: %q", err.Error())
	}
	if !strings.Contains(strings.ToLower(err.Error()), "timed out") {
		t.Fatalf("expected user-friendly timeout error, got: %q", err.Error())
	}
}

func TestParseICSOwnerRSVPAutoDetectAndOverride(t *testing.T) {
	utc := time.UTC
	ics := strings.Join([]string{
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"X-WR-CALNAME:owner@example.com",
		"BEGIN:VEVENT",
		"UID:rsvp-accepted",
		"DTSTART:20261217T090000Z",
		"DTEND:20261217T093000Z",
		"SUMMARY:Accepted Sync",
		"ORGANIZER:mailto:boss@example.com",
		"ATTENDEE;CN=Owner;PARTSTAT=ACCEPTED:mailto:owner@example.com",
		"END:VEVENT",
		"BEGIN:VEVENT",
		"UID:rsvp-maybe",
		"DTSTART:20261217T100000Z",
		"DTEND:20261217T103000Z",
		"SUMMARY:Maybe Sync",
		"ORGANIZER:mailto:boss@example.com",
		"ATTENDEE;CN=Owner;PARTSTAT=TENTATIVE:mailto:owner@example.com",
		"END:VEVENT",
		"BEGIN:VEVENT",
		"UID:rsvp-pending",
		"DTSTART:20261217T110000Z",
		"DTEND:20261217T113000Z",
		"SUMMARY:Unanswered Sync",
		"ORGANIZER:mailto:boss@example.com",
		"ATTENDEE;CN=Owner;PARTSTAT=NEEDS-ACTION:mailto:owner@example.com",
		"END:VEVENT",
		"BEGIN:VEVENT",
		"UID:rsvp-declined",
		"DTSTART:20261217T120000Z",
		"DTEND:20261217T123000Z",
		"SUMMARY:Declined Sync",
		"ORGANIZER:mailto:boss@example.com",
		"ATTENDEE;CN=Owner;PARTSTAT=DECLINED:mailto:owner@example.com",
		"END:VEVENT",
		"BEGIN:VEVENT",
		"UID:rsvp-solo",
		"DTSTART:20261217T130000Z",
		"DTEND:20261217T133000Z",
		"SUMMARY:Focus Block",
		"END:VEVENT",
		"END:VCALENDAR",
	}, "\n")

	start := time.Date(2026, 12, 1, 0, 0, 0, 0, utc)
	end := time.Date(2026, 12, 31, 23, 59, 59, 0, utc)

	// 1. Auto-detect via Google Calendar /ical/<email>/ URL
	gSrc := Source{
		ID:       "google",
		Name:     "Work",
		Kind:     "url",
		Location: "https://calendar.google.com/calendar/ical/owner%40example.com/private-abc123/basic.ics",
		Enabled:  true,
	}
	events, err := ParseICS(ics, gSrc, start, end, utc)
	if err != nil {
		t.Fatalf("ParseICS: %v", err)
	}
	wantByTitle := map[string]string{
		"Accepted Sync":   "accepted",
		"Maybe Sync":      "tentative",
		"Unanswered Sync": "needs-action",
		"Declined Sync":   "declined",
		"Focus Block":     "",
	}
	if len(events) != len(wantByTitle) {
		t.Fatalf("expected %d events, got %d", len(wantByTitle), len(events))
	}
	for _, ev := range events {
		if got, want := ev.ResponseStatus, wantByTitle[ev.Title]; got != want {
			t.Fatalf("%q ResponseStatus = %q, want %q", ev.Title, got, want)
		}
	}

	// 2. Explicit src.Email override (e.g. Outlook/local .ics with alias)
	overrideSrc := Source{
		ID:       "local",
		Name:     "Local",
		Kind:     "file",
		Location: "/tmp/cal.ics",
		Email:    "alias@corp.com, owner@example.com",
		Enabled:  true,
	}
	events2, err := ParseICS(ics, overrideSrc, start, end, utc)
	if err != nil {
		t.Fatalf("ParseICS override: %v", err)
	}
	if events2[3].ResponseStatus != "declined" {
		t.Fatalf("expected override email to detect declined, got %q", events2[3].ResponseStatus)
	}
}

func TestParseICSEventLinks(t *testing.T) {
	utc := time.UTC
	ics := strings.Join([]string{
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"BEGIN:VEVENT",
		"UID:abc123xyz@google.com",
		"DTSTART:20261218T090000Z",
		"DTEND:20261218T100000Z",
		"SUMMARY:Native Google Meeting",
		"END:VEVENT",
		"BEGIN:VEVENT",
		"UID:040000008200E00074C5B7101A82E008",
		"DTSTART:20261218T110000Z",
		"DTEND:20261218T120000Z",
		"SUMMARY:External Exchange Invite",
		"END:VEVENT",
		"BEGIN:VEVENT",
		"UID:explicit-url-1",
		"DTSTART:20261218T130000Z",
		"DTEND:20261218T140000Z",
		"SUMMARY:Event With Explicit URL",
		"URL:https://events.example.com/item/42",
		"END:VEVENT",
		"END:VCALENDAR",
	}, "\n")

	gSrc := Source{
		ID:       "google",
		Name:     "Work",
		Kind:     "url",
		Location: "https://calendar.google.com/calendar/ical/alice%40example.com/private-secret/basic.ics",
		Enabled:  true,
	}
	start := time.Date(2026, 12, 1, 0, 0, 0, 0, utc)
	end := time.Date(2026, 12, 31, 23, 59, 59, 0, utc)

	events, err := ParseICS(ics, gSrc, start, end, utc)
	if err != nil {
		t.Fatalf("ParseICS: %v", err)
	}
	if len(events) != 3 {
		t.Fatalf("expected 3 events, got %d", len(events))
	}
	if !strings.HasPrefix(events[0].EventLink, "https://calendar.google.com/calendar/event?eid=") {
		t.Fatalf("expected Google eid event link, got %q", events[0].EventLink)
	}
	if events[1].EventLink != "https://calendar.google.com/calendar/r/day/2026/12/18" {
		t.Fatalf("expected Google day fallback link for external UID, got %q", events[1].EventLink)
	}
	if events[2].EventLink != "https://events.example.com/item/42" {
		t.Fatalf("expected explicit URL preserved, got %q", events[2].EventLink)
	}
}
