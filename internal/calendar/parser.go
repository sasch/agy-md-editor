package calendar

import (
	"encoding/base64"
	"fmt"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

type rawProp struct {
	Name   string
	Params map[string]string
	Value  string
}

type rawEvent struct {
	UID              string
	Summary          string
	Description      string
	AltDescription   string
	Location         string
	URL              string
	GoogleConference string
	Status           string
	Organizer        string
	OrganizerEmail   string
	Attendees        []Attendee
	Start            time.Time
	HasStart         bool
	End              time.Time
	HasEnd           bool
	Duration         time.Duration
	HasDuration      bool
	AllDay           bool
	RRule            string
	ExDates          []exDateEntry
	RDates           []time.Time
	RecurrenceID     *exDateEntry
}

type exDateEntry struct {
	Time   time.Time
	AllDay bool
}

// unfoldLines joins RFC 5545 folded lines (CRLF/LF followed by a single space or tab).
func unfoldLines(raw string) []string {
	normalized := strings.ReplaceAll(raw, "\r\n", "\n")
	normalized = strings.ReplaceAll(normalized, "\r", "\n")
	rawLines := strings.Split(normalized, "\n")

	var out []string
	for _, line := range rawLines {
		if len(line) > 0 && (line[0] == ' ' || line[0] == '\t') {
			if len(out) > 0 {
				out[len(out)-1] += line[1:]
				continue
			}
		}
		out = append(out, line)
	}
	return out
}

// parsePropertyLine splits an iCal content line into name, uppercase parameter map, and raw value.
func parsePropertyLine(line string) (rawProp, bool) {
	inQuotes := false
	colonIdx := -1
	for i := 0; i < len(line); i++ {
		ch := line[i]
		if ch == '"' {
			inQuotes = !inQuotes
		} else if ch == ':' && !inQuotes {
			colonIdx = i
			break
		}
	}
	if colonIdx <= 0 {
		return rawProp{}, false
	}

	left := line[:colonIdx]
	value := line[colonIdx+1:]

	// Split left side by semicolons outside quotes
	var segments []string
	start := 0
	inQuotes = false
	for i := 0; i < len(left); i++ {
		if left[i] == '"' {
			inQuotes = !inQuotes
		} else if left[i] == ';' && !inQuotes {
			segments = append(segments, left[start:i])
			start = i + 1
		}
	}
	segments = append(segments, left[start:])

	name := strings.ToUpper(strings.TrimSpace(segments[0]))
	params := make(map[string]string, len(segments)-1)
	for _, seg := range segments[1:] {
		eq := strings.IndexByte(seg, '=')
		if eq <= 0 {
			continue
		}
		pKey := strings.ToUpper(strings.TrimSpace(seg[:eq]))
		pVal := strings.TrimSpace(seg[eq+1:])
		if len(pVal) >= 2 && pVal[0] == '"' && pVal[len(pVal)-1] == '"' {
			pVal = pVal[1 : len(pVal)-1]
		}
		params[pKey] = pVal
	}

	return rawProp{
		Name:   name,
		Params: params,
		Value:  value,
	}, true
}

// unescapeICalText decodes RFC 5545 escaped sequences in TEXT values.
func unescapeICalText(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for i := 0; i < len(s); i++ {
		if s[i] == '\\' && i+1 < len(s) {
			switch s[i+1] {
			case 'n', 'N':
				b.WriteByte('\n')
				i++
			case ',':
				b.WriteByte(',')
				i++
			case ';':
				b.WriteByte(';')
				i++
			case '\\':
				b.WriteByte('\\')
				i++
			default:
				b.WriteByte(s[i])
			}
		} else {
			b.WriteByte(s[i])
		}
	}
	return b.String()
}

func parseICalDateTime(value string, tzid string, localLoc *time.Location) (time.Time, bool, error) {
	if localLoc == nil {
		localLoc = time.Local
	}
	v := strings.TrimSpace(value)
	if len(v) == 8 && !strings.Contains(v, "T") {
		t, err := time.ParseInLocation("20060102", v, localLoc)
		if err != nil {
			return time.Time{}, false, err
		}
		return t, true, nil
	}
	if strings.HasSuffix(v, "Z") {
		t, err := time.Parse("20060102T150405Z", v)
		if err != nil {
			return time.Time{}, false, err
		}
		return t, false, nil
	}
	loc := resolveLocation(tzid, localLoc)
	t, err := time.ParseInLocation("20060102T150405", v, loc)
	if err != nil {
		return time.Time{}, false, err
	}
	return t, false, nil
}

var durationRe = regexp.MustCompile(`^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$`)

func parseICalDuration(val string) (time.Duration, bool) {
	m := durationRe.FindStringSubmatch(strings.TrimSpace(strings.ToUpper(val)))
	if len(m) == 0 {
		return 0, false
	}
	parseNum := func(s string) int {
		if s == "" {
			return 0
		}
		n, _ := strconv.Atoi(s)
		return n
	}
	weeks := parseNum(m[2])
	days := parseNum(m[3])
	hours := parseNum(m[4])
	mins := parseNum(m[5])
	secs := parseNum(m[6])

	d := time.Duration(weeks*7+days)*24*time.Hour +
		time.Duration(hours)*time.Hour +
		time.Duration(mins)*time.Minute +
		time.Duration(secs)*time.Second
	if m[1] == "-" {
		d = -d
	}
	return d, true
}

func parseMailto(raw string) string {
	v := strings.TrimSpace(raw)
	if len(v) >= 7 && strings.EqualFold(v[:7], "mailto:") {
		return strings.TrimSpace(v[7:])
	}
	return v
}

func formatOrganizer(prop rawProp) string {
	cn := strings.TrimSpace(prop.Params["CN"])
	email := parseMailto(prop.Value)
	if cn != "" && email != "" && !strings.EqualFold(cn, email) {
		return fmt.Sprintf("%s <%s>", cn, email)
	}
	if cn != "" {
		return cn
	}
	return email
}

func parseAttendee(prop rawProp) (Attendee, bool) {
	// Skip meeting rooms / resources when explicitly marked
	cuType := strings.ToUpper(strings.TrimSpace(prop.Params["CUTYPE"]))
	if cuType == "ROOM" || cuType == "RESOURCE" {
		return Attendee{}, false
	}
	cn := strings.TrimSpace(prop.Params["CN"])
	email := parseMailto(prop.Value)
	if cn == "" && email == "" {
		return Attendee{}, false
	}
	if cn == "" {
		cn = email
	}
	return Attendee{
		Name:   cn,
		Email:  email,
		Status: strings.ToUpper(strings.TrimSpace(prop.Params["PARTSTAT"])),
		Role:   strings.ToUpper(strings.TrimSpace(prop.Params["ROLE"])),
	}, true
}

// ParseICS parses RFC 5545 calendar data and expands events overlapping [rangeStart, rangeEnd].
func ParseICS(icsData string, src Source, rangeStart, rangeEnd time.Time, displayLoc *time.Location) ([]CalendarEvent, error) {
	if displayLoc == nil {
		displayLoc = time.Local
	}
	lines := unfoldLines(icsData)

	var stack []string
	var rawEvents []*rawEvent
	var current *rawEvent
	var calName string

	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			continue
		}
		upper := strings.ToUpper(trimmed)
		if strings.HasPrefix(upper, "BEGIN:") {
			comp := strings.TrimSpace(upper[len("BEGIN:"):])
			stack = append(stack, comp)
			if comp == "VEVENT" && len(stack) >= 1 {
				current = &rawEvent{}
			}
			continue
		}
		if strings.HasPrefix(upper, "END:") {
			comp := strings.TrimSpace(upper[len("END:"):])
			if comp == "VEVENT" && current != nil {
				if current.HasStart {
					rawEvents = append(rawEvents, current)
				}
				current = nil
			}
			if len(stack) > 0 {
				stack = stack[:len(stack)-1]
			}
			continue
		}

		// Capture calendar-level X-WR-CALNAME for automatic owner email detection
		if len(stack) == 1 && stack[0] == "VCALENDAR" {
			if prop, ok := parsePropertyLine(line); ok && prop.Name == "X-WR-CALNAME" {
				calName = strings.TrimSpace(unescapeICalText(prop.Value))
			}
			continue
		}

		// Only read properties directly inside VEVENT (skip nested VALARM, etc.)
		if current == nil || len(stack) == 0 || stack[len(stack)-1] != "VEVENT" {
			continue
		}

		prop, ok := parsePropertyLine(line)
		if !ok {
			continue
		}

		switch prop.Name {
		case "UID":
			current.UID = strings.TrimSpace(prop.Value)
		case "SUMMARY":
			current.Summary = unescapeICalText(prop.Value)
		case "DESCRIPTION":
			current.Description = unescapeICalText(prop.Value)
		case "X-ALT-DESC":
			current.AltDescription = unescapeICalText(prop.Value)
		case "LOCATION":
			current.Location = unescapeICalText(prop.Value)
		case "URL":
			current.URL = strings.TrimSpace(prop.Value)
		case "X-GOOGLE-CONFERENCE":
			current.GoogleConference = strings.TrimSpace(prop.Value)
		case "STATUS":
			current.Status = strings.ToUpper(strings.TrimSpace(prop.Value))
		case "ORGANIZER":
			current.Organizer = formatOrganizer(prop)
			current.OrganizerEmail = strings.ToLower(strings.TrimSpace(parseMailto(prop.Value)))
		case "ATTENDEE":
			if att, ok := parseAttendee(prop); ok {
				current.Attendees = append(current.Attendees, att)
			}
		case "DTSTART":
			isDateVal := strings.EqualFold(prop.Params["VALUE"], "DATE")
			t, parsedAllDay, err := parseICalDateTime(prop.Value, prop.Params["TZID"], displayLoc)
			if err == nil {
				current.Start = t
				current.HasStart = true
				current.AllDay = isDateVal || parsedAllDay
			}
		case "DTEND":
			t, _, err := parseICalDateTime(prop.Value, prop.Params["TZID"], displayLoc)
			if err == nil {
				current.End = t
				current.HasEnd = true
			}
		case "DURATION":
			if d, ok := parseICalDuration(prop.Value); ok {
				current.Duration = d
				current.HasDuration = true
			}
		case "RRULE":
			current.RRule = strings.TrimSpace(prop.Value)
		case "EXDATE":
			isDateVal := strings.EqualFold(prop.Params["VALUE"], "DATE")
			for _, token := range strings.Split(prop.Value, ",") {
				t, parsedAllDay, err := parseICalDateTime(token, prop.Params["TZID"], displayLoc)
				if err == nil {
					current.ExDates = append(current.ExDates, exDateEntry{
						Time:   t,
						AllDay: isDateVal || parsedAllDay,
					})
				}
			}
		case "RDATE":
			for _, token := range strings.Split(prop.Value, ",") {
				t, _, err := parseICalDateTime(token, prop.Params["TZID"], displayLoc)
				if err == nil {
					current.RDates = append(current.RDates, t)
				}
			}
		case "RECURRENCE-ID":
			isDateVal := strings.EqualFold(prop.Params["VALUE"], "DATE")
			t, parsedAllDay, err := parseICalDateTime(prop.Value, prop.Params["TZID"], displayLoc)
			if err == nil {
				current.RecurrenceID = &exDateEntry{
					Time:   t,
					AllDay: isDateVal || parsedAllDay,
				}
			}
		}
	}

	ownerEmails := resolveOwnerEmails(src, calName)

	// Index RECURRENCE-ID overrides per UID so master recurring events skip overridden instances
	overridesByUID := map[string][]exDateEntry{}
	for _, ev := range rawEvents {
		if ev.UID != "" && ev.RecurrenceID != nil {
			overridesByUID[ev.UID] = append(overridesByUID[ev.UID], *ev.RecurrenceID)
		}
	}

	var result []CalendarEvent
	for idx, ev := range rawEvents {
		// Skip cancelled events (their RECURRENCE-ID was already recorded above)
		if ev.Status == "CANCELLED" {
			continue
		}
		// Skip untitled events (e.g. blank busy/placeholder blocks with no SUMMARY)
		if strings.TrimSpace(ev.Summary) == "" {
			continue
		}

		duration := resolveEventDuration(ev)
		uid := ev.UID
		if uid == "" {
			uid = fmt.Sprintf("event-%d-%d", idx, ev.Start.Unix())
		}

		if ev.RRule != "" && ev.RecurrenceID == nil {
			spec, err := parseRRule(ev.RRule, ev.Start.Location())
			if err != nil {
				// Fall back to treating as single occurrence if RRULE is malformed
				if overlapsRange(ev.Start, ev.Start.Add(duration), rangeStart, rangeEnd) {
					result = append(result, buildCalendarEvent(ev, uid, ev.Start, duration, true, src, ownerEmails, displayLoc))
				}
				continue
			}

			occStarts := expandRRule(ev.Start, duration, spec, rangeStart, rangeEnd)
			// Append any RDATE occurrences inside range
			for _, rd := range ev.RDates {
				if overlapsRange(rd, rd.Add(duration), rangeStart, rangeEnd) {
					occStarts = append(occStarts, rd)
				}
			}

			exclusions := append([]exDateEntry(nil), ev.ExDates...)
			exclusions = append(exclusions, overridesByUID[ev.UID]...)

			seenStart := map[int64]bool{}
			for _, occStart := range occStarts {
				key := occStart.UTC().Unix()
				if seenStart[key] {
					continue
				}
				if isExcludedOccurrence(occStart, ev.AllDay, exclusions, displayLoc) {
					continue
				}
				seenStart[key] = true
				result = append(result, buildCalendarEvent(ev, uid, occStart, duration, true, src, ownerEmails, displayLoc))
			}
			continue
		}

		if overlapsRange(ev.Start, ev.Start.Add(duration), rangeStart, rangeEnd) {
			isRec := ev.RecurrenceID != nil
			result = append(result, buildCalendarEvent(ev, uid, ev.Start, duration, isRec, src, ownerEmails, displayLoc))
		}
	}

	sortEvents(result)
	return result, nil
}

func resolveEventDuration(ev *rawEvent) time.Duration {
	if ev.HasEnd && !ev.End.Before(ev.Start) {
		d := ev.End.Sub(ev.Start)
		if ev.AllDay && d == 0 {
			return 24 * time.Hour
		}
		return d
	}
	if ev.HasDuration && ev.Duration >= 0 {
		return ev.Duration
	}
	if ev.AllDay {
		return 24 * time.Hour
	}
	return 0
}

func overlapsRange(start, end, rangeStart, rangeEnd time.Time) bool {
	if end.Equal(start) {
		return !start.Before(rangeStart) && !start.After(rangeEnd)
	}
	return start.Before(rangeEnd) && end.After(rangeStart)
}

func isExcludedOccurrence(occStart time.Time, eventAllDay bool, exclusions []exDateEntry, displayLoc *time.Location) bool {
	occDate := occStart.In(displayLoc).Format("2006-01-02")
	for _, ex := range exclusions {
		if ex.AllDay || eventAllDay {
			if ex.Time.In(displayLoc).Format("2006-01-02") == occDate {
				return true
			}
		} else if ex.Time.UTC().Equal(occStart.UTC()) {
			return true
		}
	}
	return false
}

func looksLikeEmail(s string) bool {
	s = strings.TrimSpace(s)
	at := strings.IndexByte(s, '@')
	if at <= 0 || at >= len(s)-1 || strings.ContainsAny(s, " \t\r\n/\\") {
		return false
	}
	return strings.Contains(s[at+1:], ".")
}

// resolveOwnerEmails determines the calendar owner's email address(es) for matching ATTENDEE PARTSTAT.
// Uses explicit src.Email when configured, otherwise auto-detects from Google Calendar /ical/<email>/
// URLs and X-WR-CALNAME headers.
func resolveOwnerEmails(src Source, calName string) map[string]bool {
	emails := map[string]bool{}

	if raw := strings.TrimSpace(src.Email); raw != "" {
		fields := strings.FieldsFunc(raw, func(r rune) bool {
			return r == ',' || r == ';' || r == ' ' || r == '\t'
		})
		for _, f := range fields {
			if clean := strings.ToLower(strings.TrimSpace(f)); clean != "" {
				emails[clean] = true
			}
		}
		if len(emails) > 0 {
			return emails
		}
	}

	// Auto-detect from Google Calendar /calendar/ical/<email>/... URLs
	if strings.ToLower(strings.TrimSpace(src.Kind)) != "file" && strings.TrimSpace(src.Location) != "" {
		if u, err := url.Parse(strings.TrimSpace(src.Location)); err == nil {
			rawPath := u.RawPath
			if rawPath == "" {
				rawPath = u.Path
			}
			parts := strings.Split(strings.Trim(rawPath, "/"), "/")
			for i := 0; i+1 < len(parts); i++ {
				if strings.EqualFold(parts[i], "ical") {
					if decoded, err := url.PathUnescape(parts[i+1]); err == nil && looksLikeEmail(decoded) {
						lower := strings.ToLower(strings.TrimSpace(decoded))
						if !strings.HasSuffix(lower, "@group.v.calendar.google.com") &&
							!strings.HasSuffix(lower, "@holiday.calendar.google.com") {
							emails[lower] = true
						}
					}
					break
				}
			}
		}
	}

	// Auto-detect from X-WR-CALNAME if it is an email address
	if looksLikeEmail(calName) {
		emails[strings.ToLower(strings.TrimSpace(calName))] = true
	}

	return emails
}

func resolveResponseStatus(ev *rawEvent, ownerEmails map[string]bool) string {
	if len(ownerEmails) == 0 || len(ev.Attendees) == 0 {
		return ""
	}
	for _, a := range ev.Attendees {
		email := strings.ToLower(strings.TrimSpace(a.Email))
		if email == "" || !ownerEmails[email] {
			continue
		}
		switch strings.ToUpper(strings.TrimSpace(a.Status)) {
		case "ACCEPTED":
			return "accepted"
		case "TENTATIVE":
			return "tentative"
		case "DECLINED":
			return "declined"
		case "NEEDS-ACTION":
			return "needs-action"
		case "":
			if ev.OrganizerEmail != "" && ownerEmails[ev.OrganizerEmail] {
				return "accepted"
			}
			return "needs-action"
		default:
			return "needs-action"
		}
	}
	return ""
}

func extractGoogleCalendarID(src Source) string {
	if strings.ToLower(strings.TrimSpace(src.Kind)) == "file" || strings.TrimSpace(src.Location) == "" {
		return ""
	}
	u, err := url.Parse(strings.TrimSpace(src.Location))
	if err != nil || !strings.Contains(strings.ToLower(u.Host), "calendar.google.com") {
		return ""
	}
	rawPath := u.RawPath
	if rawPath == "" {
		rawPath = u.Path
	}
	parts := strings.Split(strings.Trim(rawPath, "/"), "/")
	for i := 0; i+1 < len(parts); i++ {
		if strings.EqualFold(parts[i], "ical") {
			if decoded, err := url.PathUnescape(parts[i+1]); err == nil && strings.TrimSpace(decoded) != "" {
				return strings.TrimSpace(decoded)
			}
			break
		}
	}
	return ""
}

// resolveEventLink returns a direct web URL to open the calendar event in a browser:
// 1. Explicit http/https URL property from the VEVENT (RFC 5545 standard).
// 2. For Google Calendar feeds with native @google.com UIDs, constructs the direct event?eid=... link.
// 3. For Google Calendar feeds with external UIDs (e.g. Exchange invites), falls back to Google Calendar day view.
func resolveEventLink(ev *rawEvent, uid string, occStart time.Time, isRecurring bool, src Source, displayLoc *time.Location) string {
	if rawURL := strings.TrimSpace(ev.URL); rawURL != "" {
		if u, err := url.Parse(rawURL); err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != "" {
			return u.String()
		}
	}

	calID := extractGoogleCalendarID(src)
	if calID == "" {
		return ""
	}

	if strings.HasSuffix(strings.ToLower(uid), "@google.com") {
		baseID := uid[:len(uid)-len("@google.com")]
		eventID := baseID
		if isRecurring && ev.RecurrenceID == nil && !strings.Contains(baseID, "_20") {
			if ev.AllDay {
				eventID = baseID + "_" + occStart.In(displayLoc).Format("20060102")
			} else {
				eventID = baseID + "_" + occStart.UTC().Format("20060102T150405Z")
			}
		}
		eid := base64.RawStdEncoding.EncodeToString([]byte(eventID + " " + calID))
		return "https://calendar.google.com/calendar/event?eid=" + url.QueryEscape(eid)
	}

	localStart := occStart.In(displayLoc)
	return fmt.Sprintf("https://calendar.google.com/calendar/r/day/%d/%d/%d", localStart.Year(), int(localStart.Month()), localStart.Day())
}

func buildCalendarEvent(
	ev *rawEvent,
	uid string,
	occStart time.Time,
	duration time.Duration,
	isRecurring bool,
	src Source,
	ownerEmails map[string]bool,
	displayLoc *time.Location,
) CalendarEvent {
	localStart := occStart.In(displayLoc)
	localEnd := occStart.Add(duration).In(displayLoc)

	startDate := localStart.Format("2006-01-02")
	var endDate string
	if ev.AllDay {
		// All-day DTEND is exclusive per RFC 5545
		inclusiveEnd := localEnd.AddDate(0, 0, -1)
		if inclusiveEnd.Before(localStart) {
			inclusiveEnd = localStart
		}
		endDate = inclusiveEnd.Format("2006-01-02")
	} else {
		endDate = localEnd.Format("2006-01-02")
		// If a timed event ends right at 00:00:00 of the next day, keep its endDate on the day it finishes
		if localEnd.After(localStart) && localEnd.Hour() == 0 && localEnd.Minute() == 0 && localEnd.Second() == 0 {
			endDate = localEnd.Add(-time.Second).Format("2006-01-02")
		}
	}

	meetingLink := ExtractMeetingLink(
		ev.GoogleConference,
		ev.URL,
		ev.Location,
		ev.Description,
		ev.AltDescription,
	)

	eventLink := resolveEventLink(ev, uid, occStart, isRecurring, src, displayLoc)

	rawDesc := ev.Description
	if strings.TrimSpace(rawDesc) == "" && strings.TrimSpace(ev.AltDescription) != "" {
		rawDesc = ev.AltDescription
	}
	cleanDesc := CleanDescription(rawDesc)

	title := strings.TrimSpace(ev.Summary)

	attendees := make([]Attendee, 0, len(ev.Attendees))
	seenEmails := map[string]bool{}
	for _, a := range ev.Attendees {
		key := strings.ToLower(strings.TrimSpace(a.Email))
		if key == "" {
			key = strings.ToLower(strings.TrimSpace(a.Name))
		}
		if seenEmails[key] {
			continue
		}
		seenEmails[key] = true
		attendees = append(attendees, a)
	}

	eventID := fmt.Sprintf("%s::%s::%d", src.ID, uid, localStart.Unix())

	return CalendarEvent{
		ID:             eventID,
		UID:            uid,
		CalendarID:     src.ID,
		CalendarName:   src.Name,
		CalendarColor:  src.Color,
		Title:          title,
		Start:          localStart.Format(time.RFC3339),
		End:            localEnd.Format(time.RFC3339),
		StartDate:      startDate,
		EndDate:        endDate,
		AllDay:         ev.AllDay,
		Location:       strings.TrimSpace(ev.Location),
		Organizer:      ev.Organizer,
		Attendees:      attendees,
		Description:    cleanDesc,
		MeetingLink:    meetingLink,
		EventLink:      eventLink,
		Status:         ev.Status,
		ResponseStatus: resolveResponseStatus(ev, ownerEmails),
		IsRecurring:    isRecurring,
	}
}

func sortEvents(events []CalendarEvent) {
	sort.SliceStable(events, func(i, j int) bool {
		if events[i].StartDate != events[j].StartDate {
			return events[i].StartDate < events[j].StartDate
		}
		if events[i].AllDay != events[j].AllDay {
			return events[i].AllDay
		}
		if events[i].Start != events[j].Start {
			return events[i].Start < events[j].Start
		}
		return strings.ToLower(events[i].Title) < strings.ToLower(events[j].Title)
	})
}
