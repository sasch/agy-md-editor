package calendar

import (
	"html"
	"regexp"
	"strings"
)

var (
	styleScriptRe = regexp.MustCompile(`(?is)<(style|script)[^>]*>.*?</(style|script)>`)
	anchorRe      = regexp.MustCompile(`(?is)<a\s+[^>]*href=["']([^"']+)["'][^>]*>(.*?)</a>`)
	blockBreakRe  = regexp.MustCompile(`(?i)</?(?:br|p|div|tr|h[1-6])\b[^>]*>`)
	listItemRe    = regexp.MustCompile(`(?i)<li\b[^>]*>`)
	htmlTagRe     = regexp.MustCompile(`</?(?:!DOCTYPE|[a-zA-Z][a-zA-Z0-9-]*)(?:\s[^>]*)?/?>`)
	multiBlankRe  = regexp.MustCompile(`\n{3,}`)

	// Meeting link patterns ordered by specificity
	meetingLinkPatterns = []*regexp.Regexp{
		regexp.MustCompile(`https?://teams\.microsoft\.com/l/meetup-join/[^\s<>)"'\]]+`),
		regexp.MustCompile(`https?://teams\.live\.com/meet/[^\s<>)"'\]]+`),
		regexp.MustCompile(`https?://(?:[a-z0-9-]+\.)?zoom\.us/(?:j|w|my|wc/join)/[^\s<>)"'\]]+`),
		regexp.MustCompile(`https?://meet\.google\.com/[a-z]{3}-[a-z]{4}-[a-z]{3}(?:[^\s<>)"'\]]*)?`),
		regexp.MustCompile(`https?://[a-z0-9-]+\.webex\.com/(?:meet|join|[a-z0-9-]+/j\.php)[^\s<>)"'\]]*`),
		regexp.MustCompile(`https?://meet\.jit\.si/[^\s<>)"'\]]+`),
		regexp.MustCompile(`https?://(?:meet\.goto\.com|global\.gotomeeting\.com/join)/[^\s<>)"'\]]+`),
		regexp.MustCompile(`https?://whereby\.com/[^\s<>)"'\]]+`),
	}

	googleFooterRe  = regexp.MustCompile(`(?s)-::~:~::~:~:~:~:~:~:.*?-::~:~::~:~:~:~:~:~:-`)
	teamsSepRe      = regexp.MustCompile(`(?m)^[ \t]*_{10,}[ \t]*$`)
	zoomFooterStart = regexp.MustCompile(`(?im)^[ \t]*(?:Join Zoom Meeting|Zoom-Meeting beitreten|One tap mobile|Dial by your location)\b`)
	teamsLineMarker = regexp.MustCompile(`(?i)(?:microsoft teams|join the meeting now|jetzt an der besprechung teilnehmen|need help\?|benötigen sie hilfe\?|meeting id:|besprechungs-id:)`)
	googleMeetBlock = regexp.MustCompile(`(?im)(?:^[ \t]*|(?:\s))(?:Join with Google Meet|Mit Google Meet teilnehmen|Über Google Meet teilnehmen|Or dial:|Oder telefonisch:|Oder per Telefon:|More phone numbers:|Weitere Telefonnummern:|Learn more about Meet|Weitere Informationen zu Meet)`)
)

// ExtractMeetingLink scans candidate fields (URL, LOCATION, X-GOOGLE-CONFERENCE, DESCRIPTION, etc.)
// and returns the first recognized video-conferencing join URL.
func ExtractMeetingLink(candidates ...string) string {
	for _, raw := range candidates {
		if strings.TrimSpace(raw) == "" {
			continue
		}
		unescaped := html.UnescapeString(raw)
		for _, re := range meetingLinkPatterns {
			if match := re.FindString(unescaped); match != "" {
				return strings.TrimRight(match, ".,;:!?)]}>\"'")
			}
		}
	}
	return ""
}

// CleanDescription converts HTML markup to plain readable text and strips common
// Microsoft Teams, Zoom, and Google Meet boilerplate footers.
func CleanDescription(raw string) string {
	text := strings.ReplaceAll(raw, "\r\n", "\n")
	text = strings.ReplaceAll(text, "\r", "\n")
	if strings.TrimSpace(text) == "" {
		return ""
	}

	// Detect and strip HTML markup if present
	if strings.Contains(text, "<") && strings.Contains(text, ">") {
		text = styleScriptRe.ReplaceAllString(text, "")
		text = anchorRe.ReplaceAllStringFunc(text, func(m string) string {
			sub := anchorRe.FindStringSubmatch(m)
			if len(sub) < 3 {
				return m
			}
			href := strings.TrimSpace(sub[1])
			label := strings.TrimSpace(htmlTagRe.ReplaceAllString(sub[2], ""))
			if label == "" || label == href {
				return href
			}
			if strings.HasPrefix(href, "http://") || strings.HasPrefix(href, "https://") {
				return label + " (" + href + ")"
			}
			return label
		})
		text = listItemRe.ReplaceAllString(text, "\n- ")
		text = blockBreakRe.ReplaceAllString(text, "\n")
		text = htmlTagRe.ReplaceAllString(text, "")
		text = html.UnescapeString(text)
	}

	// Replace non-breaking spaces with regular spaces
	text = strings.ReplaceAll(text, "\u00a0", " ")

	// Strip Google Calendar notice footer block (-::~:~:: ... -::~:~:::-)
	text = googleFooterRe.ReplaceAllString(text, "")

	// Strip Microsoft Teams footer blocks delimited by long underscore separators
	if loc := teamsSepRe.FindStringIndex(text); loc != nil {
		tail := text[loc[0]:]
		if teamsLineMarker.MatchString(tail) {
			text = text[:loc[0]]
		}
	}

	// Strip trailing Zoom boilerplate block
	if loc := zoomFooterStart.FindStringIndex(text); loc != nil {
		text = text[:loc[0]]
	}

	// Strip standalone Google Meet join block if it appears at the bottom
	if loc := googleMeetBlock.FindStringIndex(text); loc != nil {
		text = text[:loc[0]]
	}

	// Trim trailing whitespace per line and collapse excessive blank lines
	lines := strings.Split(text, "\n")
	for i, line := range lines {
		lines[i] = strings.TrimRight(line, " \t")
	}
	text = strings.Join(lines, "\n")
	text = multiBlankRe.ReplaceAllString(text, "\n\n")
	return strings.TrimSpace(text)
}
