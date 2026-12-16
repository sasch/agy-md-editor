package calendar

import (
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"
)

const maxRRuleIterations = 5000

type byDayRule struct {
	Ordinal int // 0 means every occurrence of that weekday; positive (1..5) or negative (-5..-1)
	Weekday time.Weekday
}

type rruleSpec struct {
	Freq       string
	Interval   int
	Count      int
	Until      *time.Time
	ByDay      []byDayRule
	ByMonthDay []int
	ByMonth    []time.Month
	Wkst       time.Weekday
}

var icalWeekdays = map[string]time.Weekday{
	"SU": time.Sunday,
	"MO": time.Monday,
	"TU": time.Tuesday,
	"WE": time.Wednesday,
	"TH": time.Thursday,
	"FR": time.Friday,
	"SA": time.Saturday,
}

func parseRRule(raw string, eventLoc *time.Location) (*rruleSpec, error) {
	if eventLoc == nil {
		eventLoc = time.Local
	}
	spec := &rruleSpec{
		Interval: 1,
		Wkst:     time.Monday,
	}

	parts := strings.Split(strings.TrimSpace(raw), ";")
	for _, part := range parts {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		kv := strings.SplitN(part, "=", 2)
		if len(kv) != 2 {
			continue
		}
		key := strings.ToUpper(strings.TrimSpace(kv[0]))
		val := strings.TrimSpace(kv[1])

		switch key {
		case "FREQ":
			spec.Freq = strings.ToUpper(val)
		case "INTERVAL":
			if n, err := strconv.Atoi(val); err == nil && n > 0 {
				spec.Interval = n
			}
		case "COUNT":
			if n, err := strconv.Atoi(val); err == nil && n > 0 {
				spec.Count = n
			}
		case "UNTIL":
			if t, allDay, err := parseICalDateTime(val, "", eventLoc); err == nil {
				if allDay {
					// Include the entire UNTIL calendar day
					endOfDay := time.Date(t.Year(), t.Month(), t.Day(), 23, 59, 59, 0, eventLoc)
					spec.Until = &endOfDay
				} else {
					spec.Until = &t
				}
			}
		case "WKST":
			if wd, ok := icalWeekdays[strings.ToUpper(val)]; ok {
				spec.Wkst = wd
			}
		case "BYDAY":
			for _, token := range strings.Split(val, ",") {
				token = strings.ToUpper(strings.TrimSpace(token))
				if len(token) < 2 {
					continue
				}
				dayCode := token[len(token)-2:]
				wd, ok := icalWeekdays[dayCode]
				if !ok {
					continue
				}
				ord := 0
				if len(token) > 2 {
					if n, err := strconv.Atoi(token[:len(token)-2]); err == nil {
						ord = n
					}
				}
				spec.ByDay = append(spec.ByDay, byDayRule{Ordinal: ord, Weekday: wd})
			}
		case "BYMONTHDAY":
			for _, token := range strings.Split(val, ",") {
				if n, err := strconv.Atoi(strings.TrimSpace(token)); err == nil && n != 0 && n >= -31 && n <= 31 {
					spec.ByMonthDay = append(spec.ByMonthDay, n)
				}
			}
		case "BYMONTH":
			for _, token := range strings.Split(val, ",") {
				if n, err := strconv.Atoi(strings.TrimSpace(token)); err == nil && n >= 1 && n <= 12 {
					spec.ByMonth = append(spec.ByMonth, time.Month(n))
				}
			}
		}
	}

	if spec.Freq == "" {
		return nil, fmt.Errorf("missing FREQ in RRULE")
	}
	return spec, nil
}

func daysInMonth(year int, month time.Month) int {
	return time.Date(year, month+1, 0, 0, 0, 0, 0, time.UTC).Day()
}

func matchingMonthDays(year int, month time.Month, spec *rruleSpec, defaultDay int) []int {
	dim := daysInMonth(year, month)
	daySet := map[int]struct{}{}

	if len(spec.ByDay) > 0 {
		for _, rule := range spec.ByDay {
			var matches []int
			for d := 1; d <= dim; d++ {
				if time.Date(year, month, d, 0, 0, 0, 0, time.UTC).Weekday() == rule.Weekday {
					matches = append(matches, d)
				}
			}
			if rule.Ordinal == 0 {
				for _, d := range matches {
					daySet[d] = struct{}{}
				}
			} else if rule.Ordinal > 0 && rule.Ordinal <= len(matches) {
				daySet[matches[rule.Ordinal-1]] = struct{}{}
			} else if rule.Ordinal < 0 {
				idx := len(matches) + rule.Ordinal
				if idx >= 0 && idx < len(matches) {
					daySet[matches[idx]] = struct{}{}
				}
			}
		}
	} else if len(spec.ByMonthDay) > 0 {
		for _, md := range spec.ByMonthDay {
			if md > 0 && md <= dim {
				daySet[md] = struct{}{}
			} else if md < 0 {
				resolved := dim + 1 + md
				if resolved >= 1 && resolved <= dim {
					daySet[resolved] = struct{}{}
				}
			}
		}
	} else if defaultDay >= 1 && defaultDay <= dim {
		daySet[defaultDay] = struct{}{}
	}

	out := make([]int, 0, len(daySet))
	for d := range daySet {
		out = append(out, d)
	}
	sort.Ints(out)
	return out
}

func weekdayOffset(day, weekStart time.Weekday) int {
	return (int(day) - int(weekStart) + 7) % 7
}

func matchesMonthFilter(month time.Month, allowed []time.Month) bool {
	if len(allowed) == 0 {
		return true
	}
	for _, m := range allowed {
		if m == month {
			return true
		}
	}
	return false
}

func matchesWeekdayFilter(wd time.Weekday, allowed []byDayRule) bool {
	if len(allowed) == 0 {
		return true
	}
	for _, r := range allowed {
		if r.Weekday == wd {
			return true
		}
	}
	return false
}

func matchesMonthDayFilter(day, dim int, allowed []int) bool {
	if len(allowed) == 0 {
		return true
	}
	for _, md := range allowed {
		if md > 0 && md == day {
			return true
		}
		if md < 0 && dim+1+md == day {
			return true
		}
	}
	return false
}

// expandRRule returns all occurrence start times overlapping [rangeStart, rangeEnd].
func expandRRule(start time.Time, duration time.Duration, spec *rruleSpec, rangeStart, rangeEnd time.Time) []time.Time {
	if spec == nil {
		return nil
	}
	loc := start.Location()
	hour, min, sec := start.Clock()
	effectiveEnd := rangeEnd
	if spec.Until != nil && spec.Until.Before(effectiveEnd) {
		effectiveEnd = *spec.Until
	}
	if effectiveEnd.Before(start) {
		return nil
	}

	var results []time.Time
	generatedCount := 0
	stepCount := 0

	emit := func(candidate time.Time) (stop bool) {
		if candidate.Before(start) {
			return false
		}
		if spec.Until != nil && candidate.After(*spec.Until) {
			return true
		}
		if candidate.After(rangeEnd) {
			return true
		}
		generatedCount++
		if spec.Count > 0 && generatedCount > spec.Count {
			return true
		}
		candEnd := candidate.Add(duration)
		// Overlap check: candidate starts <= rangeEnd and ends >= rangeStart
		if !candEnd.Before(rangeStart) && !candidate.After(rangeEnd) {
			results = append(results, candidate)
		}
		if spec.Count > 0 && generatedCount >= spec.Count {
			return true
		}
		return false
	}

	switch spec.Freq {
	case "DAILY":
		cur := start
		// Fast-forward when COUNT is not used and start is far in the past
		if spec.Count == 0 && len(spec.ByDay) == 0 && len(spec.ByMonth) == 0 && len(spec.ByMonthDay) == 0 {
			searchStart := rangeStart.Add(-duration - 24*time.Hour)
			if cur.Before(searchStart) {
				daysDiff := int(searchStart.Sub(cur).Hours() / 24)
				steps := daysDiff / spec.Interval
				if steps > 0 {
					cur = time.Date(cur.Year(), cur.Month(), cur.Day()+steps*spec.Interval, hour, min, sec, 0, loc)
				}
			}
		}
		for stepCount < maxRRuleIterations {
			stepCount++
			if cur.After(effectiveEnd) {
				break
			}
			dim := daysInMonth(cur.Year(), cur.Month())
			if matchesMonthFilter(cur.Month(), spec.ByMonth) &&
				matchesWeekdayFilter(cur.Weekday(), spec.ByDay) &&
				matchesMonthDayFilter(cur.Day(), dim, spec.ByMonthDay) {
				if emit(cur) {
					break
				}
			}
			cur = time.Date(cur.Year(), cur.Month(), cur.Day()+spec.Interval, hour, min, sec, 0, loc)
		}

	case "WEEKLY":
		weekAnchor := time.Date(start.Year(), start.Month(), start.Day()-weekdayOffset(start.Weekday(), spec.Wkst), hour, min, sec, 0, loc)
		weekdays := make([]time.Weekday, 0, len(spec.ByDay))
		if len(spec.ByDay) > 0 {
			seen := map[time.Weekday]bool{}
			for _, r := range spec.ByDay {
				if !seen[r.Weekday] {
					seen[r.Weekday] = true
					weekdays = append(weekdays, r.Weekday)
				}
			}
			sort.Slice(weekdays, func(i, j int) bool {
				return weekdayOffset(weekdays[i], spec.Wkst) < weekdayOffset(weekdays[j], spec.Wkst)
			})
		} else {
			weekdays = []time.Weekday{start.Weekday()}
		}

		// Fast-forward if COUNT is unset
		if spec.Count == 0 {
			searchStart := rangeStart.Add(-duration - 7*24*time.Hour)
			if weekAnchor.Before(searchStart) {
				weeksDiff := int(searchStart.Sub(weekAnchor).Hours() / (24 * 7))
				steps := weeksDiff / spec.Interval
				if steps > 0 {
					weekAnchor = time.Date(weekAnchor.Year(), weekAnchor.Month(), weekAnchor.Day()+steps*7*spec.Interval, hour, min, sec, 0, loc)
				}
			}
		}

		for stepCount < maxRRuleIterations {
			stepCount++
			if weekAnchor.After(effectiveEnd) {
				break
			}
			stopped := false
			for _, wd := range weekdays {
				offset := weekdayOffset(wd, spec.Wkst)
				cand := time.Date(weekAnchor.Year(), weekAnchor.Month(), weekAnchor.Day()+offset, hour, min, sec, 0, loc)
				if !matchesMonthFilter(cand.Month(), spec.ByMonth) {
					continue
				}
				if emit(cand) {
					stopped = true
					break
				}
			}
			if stopped {
				break
			}
			weekAnchor = time.Date(weekAnchor.Year(), weekAnchor.Month(), weekAnchor.Day()+7*spec.Interval, hour, min, sec, 0, loc)
		}

	case "MONTHLY":
		year := start.Year()
		monthIdx := int(start.Month()) - 1

		if spec.Count == 0 {
			searchStart := rangeStart.Add(-duration - 31*24*time.Hour)
			curMonthStart := time.Date(year, time.Month(monthIdx+1), 1, hour, min, sec, 0, loc)
			if curMonthStart.Before(searchStart) {
				monthsDiff := (searchStart.Year()-year)*12 + (int(searchStart.Month()) - 1 - monthIdx)
				steps := monthsDiff / spec.Interval
				if steps > 0 {
					total := monthIdx + steps*spec.Interval
					year += total / 12
					monthIdx = total % 12
				}
			}
		}

		for stepCount < maxRRuleIterations {
			stepCount++
			m := time.Month(monthIdx + 1)
			monthStart := time.Date(year, m, 1, hour, min, sec, 0, loc)
			if monthStart.After(effectiveEnd) {
				break
			}
			if matchesMonthFilter(m, spec.ByMonth) {
				days := matchingMonthDays(year, m, spec, start.Day())
				stopped := false
				for _, d := range days {
					cand := time.Date(year, m, d, hour, min, sec, 0, loc)
					if emit(cand) {
						stopped = true
						break
					}
				}
				if stopped {
					break
				}
			}
			monthIdx += spec.Interval
			year += monthIdx / 12
			monthIdx %= 12
		}

	case "YEARLY":
		year := start.Year()
		if spec.Count == 0 {
			searchStart := rangeStart.Add(-duration - 366*24*time.Hour)
			if year < searchStart.Year() {
				yearsDiff := searchStart.Year() - year
				steps := yearsDiff / spec.Interval
				if steps > 0 {
					year += steps * spec.Interval
				}
			}
		}

		months := spec.ByMonth
		if len(months) == 0 {
			months = []time.Month{start.Month()}
		} else {
			sorted := append([]time.Month(nil), months...)
			sort.Slice(sorted, func(i, j int) bool { return sorted[i] < sorted[j] })
			months = sorted
		}

		for stepCount < maxRRuleIterations {
			stepCount++
			yearStart := time.Date(year, time.January, 1, 0, 0, 0, 0, loc)
			if yearStart.After(effectiveEnd) {
				break
			}
			stopped := false
			for _, m := range months {
				days := matchingMonthDays(year, m, spec, start.Day())
				for _, d := range days {
					cand := time.Date(year, m, d, hour, min, sec, 0, loc)
					if emit(cand) {
						stopped = true
						break
					}
				}
				if stopped {
					break
				}
			}
			if stopped {
				break
			}
			year += spec.Interval
		}
	}

	return results
}
