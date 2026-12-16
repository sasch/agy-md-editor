package calendar

import (
	"strings"
	"time"
	_ "time/tzdata"
)

// windowsToIANA maps common Windows timezone IDs (emitted by Outlook/Exchange/M365)
// to standard IANA timezone names recognized by Go's time.LoadLocation.
var windowsToIANA = map[string]string{
	"utc":                            "UTC",
	"coordinated universal time":     "UTC",
	"gmt standard time":              "Europe/London",
	"greenwich standard time":        "Atlantic/Reykjavik",
	"w. europe standard time":        "Europe/Berlin",
	"central europe standard time":   "Europe/Budapest",
	"romance standard time":          "Europe/Paris",
	"central european standard time": "Europe/Warsaw",
	"gtb standard time":              "Europe/Bucharest",
	"fle standard time":              "Europe/Kiev",
	"e. europe standard time":        "Europe/Chisinau",
	"russian standard time":          "Europe/Moscow",
	"turkey standard time":           "Europe/Istanbul",
	"israel standard time":           "Asia/Jerusalem",
	"south africa standard time":     "Africa/Johannesburg",
	"arabian standard time":          "Asia/Dubai",
	"india standard time":            "Asia/Kolkata",
	"singapore standard time":        "Asia/Singapore",
	"china standard time":            "Asia/Shanghai",
	"tokyo standard time":            "Asia/Tokyo",
	"korea standard time":            "Asia/Seoul",
	"aus eastern standard time":      "Australia/Sydney",
	"new zealand standard time":      "Pacific/Auckland",
	"eastern standard time":          "America/New_York",
	"us eastern standard time":       "America/Indianapolis",
	"central standard time":          "America/Chicago",
	"mountain standard time":         "America/Denver",
	"us mountain standard time":      "America/Phoenix",
	"pacific standard time":          "America/Los_Angeles",
	"alaskan standard time":          "America/Anchorage",
	"hawaiian standard time":         "Pacific/Honolulu",
	"atlantic standard time":         "America/Halifax",
	"e. south america standard time": "America/Sao_Paulo",
	"argentina standard time":        "America/Argentina/Buenos_Aires",
	"cet":                            "Europe/Berlin",
	"cest":                           "Europe/Berlin",
	"mez":                            "Europe/Berlin",
	"mesz":                           "Europe/Berlin",
}

// resolveLocation resolves an iCal TZID parameter to a *time.Location,
// falling back to localLoc if the timezone cannot be loaded.
func resolveLocation(tzid string, localLoc *time.Location) *time.Location {
	if localLoc == nil {
		localLoc = time.Local
	}
	clean := strings.TrimSpace(strings.Trim(tzid, `"`))
	if clean == "" {
		return localLoc
	}
	if strings.EqualFold(clean, "UTC") || strings.EqualFold(clean, "Etc/UTC") || strings.EqualFold(clean, "Z") {
		return time.UTC
	}

	// Direct IANA lookup
	if loc, err := time.LoadLocation(clean); err == nil {
		return loc
	}

	// Windows / common alias lookup
	if mapped, ok := windowsToIANA[strings.ToLower(clean)]; ok {
		if loc, err := time.LoadLocation(mapped); err == nil {
			return loc
		}
	}

	// Mozilla / Thunderbird style prefixes like "/mozilla.org/20050126_1/Europe/Berlin"
	if idx := strings.LastIndex(clean, "/"); idx > 0 {
		parts := strings.Split(clean, "/")
		if len(parts) >= 2 {
			candidate := parts[len(parts)-2] + "/" + parts[len(parts)-1]
			if loc, err := time.LoadLocation(candidate); err == nil {
				return loc
			}
		}
	}

	return localLoc
}
