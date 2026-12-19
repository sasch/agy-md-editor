package tasks

import (
	"fmt"
	"regexp"
	"strings"

	"github.com/sasch/agy-md-editor/internal/workspace"
)

// Supported due-date write formats for newly added due dates.
const (
	DueFormatEmoji    = "emoji"    // 📅 YYYY-MM-DD
	DueFormatPlain    = "plain"    // due:YYYY-MM-DD
	DueFormatAtParen  = "at_paren" // @due(YYYY-MM-DD)
	DueFormatDataview = "dataview" // [due:: YYYY-MM-DD]
)

var taskCheckboxPrefixRe = regexp.MustCompile(`^([ \t]*(?:[-*+]|\d+\.)\s+\[[ xX]\])(.*)$`)

// FormatDueDateToken formats an ISO YYYY-MM-DD date in the chosen Markdown task syntax.
func FormatDueDateToken(dueDate string, preferredFormat string) string {
	switch strings.ToLower(strings.TrimSpace(preferredFormat)) {
	case DueFormatPlain:
		return fmt.Sprintf("due:%s", dueDate)
	case DueFormatAtParen:
		return fmt.Sprintf("@due(%s)", dueDate)
	case DueFormatDataview:
		return fmt.Sprintf("[due:: %s]", dueDate)
	default:
		return fmt.Sprintf("📅 %s", dueDate)
	}
}

func dueDateRegexes() []*regexp.Regexp {
	return []*regexp.Regexp{dueEmojiRe, dueDataviewRe, dueAtParenRe, duePlainRe}
}

// findFirstValidDueMatch finds the first valid due-date token in masked text, returning:
// tokenStart, tokenEnd (excluding any leading whitespace matched by (?:^|\s)), dateStart, dateEnd, ok.
func findFirstValidDueMatch(masked string) (int, int, int, int, bool) {
	for _, re := range dueDateRegexes() {
		allLocs := re.FindAllStringSubmatchIndex(masked, -1)
		for _, loc := range allLocs {
			if len(loc) < 4 || loc[2] < 0 || loc[3] < 0 {
				continue
			}
			if !isValidISODate(masked[loc[2]:loc[3]]) {
				continue
			}
			tokenStart := loc[0]
			for tokenStart < loc[1] && (masked[tokenStart] == ' ' || masked[tokenStart] == '\t') {
				tokenStart++
			}
			return tokenStart, loc[1], loc[2], loc[3], true
		}
	}
	return 0, 0, 0, 0, false
}

// removeTokenCleanly removes rest[start:end] while normalizing only the immediate join spacing.
func removeTokenCleanly(rest string, start int, end int) string {
	before := rest[:start]
	after := rest[end:]

	trimmedAfter := strings.TrimLeft(after, " \t")
	if trimmedAfter == "" {
		return strings.TrimRight(before, " \t")
	}

	if strings.TrimSpace(before) == "" {
		return " " + trimmedAfter
	}

	beforeHasSpace := len(before) > 0 && (before[len(before)-1] == ' ' || before[len(before)-1] == '\t')
	afterHasSpace := len(after) > 0 && (after[0] == ' ' || after[0] == '\t')

	if beforeHasSpace && afterHasSpace {
		return before + trimmedAfter
	}
	if beforeHasSpace && strings.ContainsRune(",.;:!?)\\]", rune(trimmedAfter[0])) {
		return strings.TrimRight(before, " \t") + trimmedAfter
	}
	return before + after
}

// rewriteTaskDueDateLine updates or clears the due date on a single Markdown task line (without line ending).
func rewriteTaskDueDateLine(line string, dueDate string, preferredFormat string) (string, error) {
	m := taskCheckboxPrefixRe.FindStringSubmatch(line)
	if m == nil {
		return "", fmt.Errorf("line is not a Markdown task checkbox")
	}
	prefix := m[1]
	rest := m[2]

	dueDate = strings.TrimSpace(dueDate)
	if dueDate != "" && !isValidISODate(dueDate) {
		return "", fmt.Errorf("invalid due date %q (expected YYYY-MM-DD)", dueDate)
	}

	if dueDate == "" {
		// Remove all recognized due-date tokens outside protected spans.
		updated := rest
		for i := 0; i < 10; i++ {
			masked := maskProtectedSpans(updated)
			tokStart, tokEnd, _, _, ok := findFirstValidDueMatch(masked)
			if !ok {
				break
			}
			updated = removeTokenCleanly(updated, tokStart, tokEnd)
		}
		if strings.TrimSpace(updated) == "" {
			return prefix, nil
		}
		return prefix + updated, nil
	}

	// Editing an existing due date preserves the line's existing syntax in place.
	masked := maskProtectedSpans(rest)
	_, _, dateStart, dateEnd, found := findFirstValidDueMatch(masked)
	if found {
		updated := rest[:dateStart] + dueDate + rest[dateEnd:]
		return prefix + updated, nil
	}

	// Adding a new due date appends the preferred format cleanly.
	token := FormatDueDateToken(dueDate, preferredFormat)
	trimmedRest := strings.TrimRight(rest, " \t")
	if strings.TrimSpace(trimmedRest) == "" {
		return prefix + " " + token, nil
	}
	return prefix + trimmedRest + " " + token, nil
}

// UpdateTaskDueDate sets, edits, or clears the due date on a specific 1-based line
// of a workspace Markdown note, preserving indentation, CRLF/LF line endings, and protected spans.
func UpdateTaskDueDate(ws *workspace.Workspace, notePath string, lineNumber int, dueDate string, preferredFormat string) (string, error) {
	if ws == nil {
		return "", fmt.Errorf("no workspace open")
	}
	if lineNumber < 1 {
		return "", fmt.Errorf("invalid line number %d", lineNumber)
	}

	cleanRel := strings.ReplaceAll(strings.TrimSpace(notePath), "\\", "/")
	content, err := ws.ReadFile(cleanRel)
	if err != nil {
		return "", err
	}

	lines := strings.SplitAfter(content, "\n")
	if lineNumber > len(lines) {
		return "", fmt.Errorf("line %d out of range (file has %d lines)", lineNumber, len(lines))
	}

	rawLine := lines[lineNumber-1]
	lineEnding := ""
	body := rawLine
	if strings.HasSuffix(body, "\r\n") {
		lineEnding = "\r\n"
		body = body[:len(body)-2]
	} else if strings.HasSuffix(body, "\n") {
		lineEnding = "\n"
		body = body[:len(body)-1]
	}

	updatedBody, err := rewriteTaskDueDateLine(body, dueDate, preferredFormat)
	if err != nil {
		return "", fmt.Errorf("line %d: %w", lineNumber, err)
	}

	lines[lineNumber-1] = updatedBody + lineEnding
	if err := ws.WriteFile(cleanRel, strings.Join(lines, "")); err != nil {
		return "", err
	}
	return strings.TrimSpace(dueDate), nil
}
