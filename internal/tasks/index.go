package tasks

import (
	"fmt"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/sasch/agy-md-editor/internal/people"
	"github.com/sasch/agy-md-editor/internal/workspace"
)

var (
	headingRe  = regexp.MustCompile(`^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$`)
	taskLineRe = regexp.MustCompile("^([ \t]*)(?:[-*+]|\\d+\\.)\\s+\\[([ xX])\\](?:\\s+(.*)|\\s*)$")

	// Due date patterns: Obsidian Tasks emoji and plain text equivalents.
	dueEmojiRe    = regexp.MustCompile(`📅\x{fe0f}?\s*(\d{4}-\d{2}-\d{2})`)
	duePlainRe    = regexp.MustCompile(`(?i)(?:^|\s)due:(\d{4}-\d{2}-\d{2})(?:\b|$)`)
	dueAtParenRe  = regexp.MustCompile(`(?i)(?:^|\s)@due\((\d{4}-\d{2}-\d{2})\)`)
	dueDataviewRe = regexp.MustCompile(`(?i)\[due::\s*(\d{4}-\d{2}-\d{2})\s*\]`)

	// Priority patterns: Obsidian Tasks emoji and plain text equivalents.
	prioEmojiRe    = regexp.MustCompile(`(🔺|⏫|🔼|🔽|⏬)\x{fe0f}?`)
	prioBangRe     = regexp.MustCompile(`(?i)(?:^|\s)(!(?:highest|high|medium|med|low))(?:\s|$|[,.;:!?)\]])`)
	prioShortRe    = regexp.MustCompile(`(?i)(?:^|\s)(p[0-3])(?:\s|$|[,.;:!?)\]])`)
	prioDataviewRe = regexp.MustCompile(`(?i)\[priority::\s*(highest|high|medium|med|low)\s*\]`)

	// Inline #tags starting with a letter (excludes pure numbers like #123 and hex colors like #00ff00).
	tagRe = regexp.MustCompile(`(?:^|[\s(\[])#([A-Za-z][A-Za-z0-9_\-/]*)`)

	// Markdown inline link and image patterns for clean display text.
	mdLinkRe    = regexp.MustCompile(`!?\[([^\]]*)\]\((?:<[^>]+>|[^)]+)\)`)
	boldStarRe  = regexp.MustCompile(`\*\*(.+?)\*\*`)
	boldUnderRe = regexp.MustCompile(`__(.+?)__`)
	multiSpaceR = regexp.MustCompile(`\s{2,}`)
)

// NormalizeExcludedFolders cleans, normalizes, and deduplicates workspace-relative folder paths.
func NormalizeExcludedFolders(raw []string) []string {
	seen := make(map[string]struct{}, len(raw))
	out := make([]string, 0, len(raw))
	for _, entry := range raw {
		cleaned := strings.ReplaceAll(strings.TrimSpace(entry), "\\", "/")
		parts := strings.Split(cleaned, "/")
		var safe []string
		for _, seg := range parts {
			seg = strings.TrimSpace(seg)
			if seg == "" || seg == "." || seg == ".." {
				continue
			}
			safe = append(safe, seg)
		}
		if len(safe) == 0 {
			continue
		}
		norm := strings.Join(safe, "/")
		key := strings.ToLower(norm)
		if _, dup := seen[key]; dup {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, norm)
	}
	return out
}

func isMarkdownFile(relPath string) bool {
	lower := strings.ToLower(relPath)
	if strings.HasSuffix(lower, ".excalidraw.md") {
		return false
	}
	return strings.HasSuffix(lower, ".md") || strings.HasSuffix(lower, ".markdown")
}

func filenameStem(relPath string) string {
	base := path.Base(relPath)
	ext := path.Ext(base)
	return strings.TrimSuffix(base, ext)
}

func visualIndent(wsPrefix string) int {
	n := 0
	for _, r := range wsPrefix {
		if r == '\t' {
			n += 2
		} else {
			n++
		}
	}
	return n
}

// skipFrontmatterLineCount returns the number of leading lines occupied by YAML frontmatter, or 0.
func skipFrontmatterLineCount(lines []string) int {
	if len(lines) == 0 || strings.TrimSpace(lines[0]) != "---" {
		return 0
	}
	for i := 1; i < len(lines); i++ {
		trimmed := strings.TrimSpace(lines[i])
		if trimmed == "---" || trimmed == "..." {
			return i + 1
		}
	}
	return 0
}

// maskProtectedSpans replaces inline code spans and Markdown link destinations `](...)`
// with spaces of equal byte length so metadata regexes ignore URLs, fragments, and code samples.
func maskProtectedSpans(s string) string {
	b := []byte(s)
	n := len(b)
	i := 0
	for i < n {
		ch := b[i]
		if ch == '\\' && i+1 < n {
			i += 2
			continue
		}
		if ch == '`' {
			ticks := 0
			for i+ticks < n && b[i+ticks] == '`' {
				ticks++
			}
			closeSeq := strings.Repeat("`", ticks)
			closeIdx := strings.Index(s[i+ticks:], closeSeq)
			if closeIdx != -1 {
				end := i + ticks + closeIdx + ticks
				for k := i; k < end; k++ {
					b[k] = ' '
				}
				i = end
				continue
			}
			i += ticks
			continue
		}
		if ch == ']' && i+1 < n && b[i+1] == '(' {
			j := i + 2
			if j < n && b[j] == '<' {
				j++
				for j < n && b[j] != '>' {
					if b[j] == '\\' && j+1 < n {
						j += 2
						continue
					}
					j++
				}
				if j < n && b[j] == '>' {
					j++
				}
				for j < n && b[j] != ')' {
					j++
				}
				if j < n && b[j] == ')' {
					for k := i + 1; k <= j; k++ {
						b[k] = ' '
					}
					i = j + 1
					continue
				}
			} else {
				depth := 0
				for j < n {
					if b[j] == '\\' && j+1 < n {
						j += 2
						continue
					}
					if b[j] == '(' {
						depth++
					} else if b[j] == ')' {
						if depth == 0 {
							break
						}
						depth--
					}
					j++
				}
				if j < n && b[j] == ')' {
					for k := i + 1; k <= j; k++ {
						b[k] = ' '
					}
					i = j + 1
					continue
				}
			}
		}
		i++
	}
	return string(b)
}

func isValidISODate(dateStr string) bool {
	if len(dateStr) != 10 {
		return false
	}
	_, err := time.Parse("2006-01-02", dateStr)
	return err == nil
}

func extractDueDate(maskedBody string) string {
	for _, re := range []*regexp.Regexp{dueEmojiRe, dueDataviewRe, dueAtParenRe, duePlainRe} {
		for _, m := range re.FindAllStringSubmatch(maskedBody, -1) {
			if len(m) >= 2 && isValidISODate(m[1]) {
				return m[1]
			}
		}
	}
	return ""
}

func normalizePriorityToken(tok string) string {
	switch strings.ToLower(strings.TrimSpace(tok)) {
	case "🔺", "p0", "!highest", "highest":
		return PriorityHighest
	case "⏫", "p1", "!high", "high":
		return PriorityHigh
	case "🔼", "p2", "!med", "!medium", "medium", "med":
		return PriorityMedium
	case "🔽", "⏬", "p3", "!low", "low":
		return PriorityLow
	default:
		return PriorityNone
	}
}

func extractPriority(maskedBody string) string {
	for _, re := range []*regexp.Regexp{prioEmojiRe, prioDataviewRe, prioBangRe, prioShortRe} {
		if m := re.FindStringSubmatch(maskedBody); len(m) >= 2 {
			if p := normalizePriorityToken(m[1]); p != PriorityNone {
				return p
			}
		}
	}
	return PriorityNone
}

func extractTags(maskedBody string) []string {
	matches := tagRe.FindAllStringSubmatch(maskedBody, -1)
	if len(matches) == 0 {
		return []string{}
	}
	seen := make(map[string]struct{}, len(matches))
	tags := make([]string, 0, len(matches))
	for _, m := range matches {
		if len(m) < 2 {
			continue
		}
		raw := strings.TrimRight(m[1], "/-_")
		if raw == "" {
			continue
		}
		lower := strings.ToLower(raw)
		if _, dup := seen[lower]; dup {
			continue
		}
		seen[lower] = struct{}{}
		tags = append(tags, lower)
	}
	return tags
}

// cleanOutsideCode transforms non-code text segments while leaving inline code spans untouched.
func cleanOutsideCode(s string, fn func(string) string) string {
	var out strings.Builder
	n := len(s)
	segStart := 0
	i := 0
	for i < n {
		if s[i] == '\\' && i+1 < n {
			i += 2
			continue
		}
		if s[i] == '`' {
			ticks := 0
			for i+ticks < n && s[i+ticks] == '`' {
				ticks++
			}
			closeSeq := strings.Repeat("`", ticks)
			closeIdx := strings.Index(s[i+ticks:], closeSeq)
			if closeIdx != -1 {
				if i > segStart {
					out.WriteString(fn(s[segStart:i]))
				}
				end := i + ticks + closeIdx + ticks
				out.WriteString(s[i:end])
				i = end
				segStart = i
				continue
			}
			i += ticks
			continue
		}
		i++
	}
	if segStart < n {
		out.WriteString(fn(s[segStart:]))
	}
	return out.String()
}

// cleanTaskDisplayText strips structured due-date and priority tokens and converts Markdown links
// to their display labels while keeping inline code spans, @mentions, and sentence words intact.
func cleanTaskDisplayText(body string) string {
	clean := cleanOutsideCode(body, func(seg string) string {
		// Convert `[label](dest)` and `![alt](dest)` to their visible labels first so URLs disappear cleanly.
		seg = mdLinkRe.ReplaceAllString(seg, "$1")

		// Remove recognized due date tokens.
		seg = dueEmojiRe.ReplaceAllString(seg, " ")
		seg = dueDataviewRe.ReplaceAllString(seg, " ")
		seg = dueAtParenRe.ReplaceAllString(seg, " ")
		seg = duePlainRe.ReplaceAllString(seg, " ")

		// Remove recognized priority tokens while preserving trailing punctuation if present.
		seg = prioEmojiRe.ReplaceAllString(seg, " ")
		seg = prioDataviewRe.ReplaceAllString(seg, " ")
		seg = prioBangRe.ReplaceAllStringFunc(seg, func(match string) string {
			trimmed := strings.TrimRight(match, ",.;:!?)]")
			suffix := match[len(trimmed):]
			return " " + suffix
		})
		seg = prioShortRe.ReplaceAllStringFunc(seg, func(match string) string {
			trimmed := strings.TrimRight(match, ",.;:!?)]")
			suffix := match[len(trimmed):]
			return " " + suffix
		})

		// Lightly strip bold markers for cleaner sidebar scanning.
		seg = boldStarRe.ReplaceAllString(seg, "$1")
		seg = boldUnderRe.ReplaceAllString(seg, "$1")
		return seg
	})
	clean = multiSpaceR.ReplaceAllString(clean, " ")
	return strings.TrimSpace(clean)
}

type taskStackEntry struct {
	indent     int
	lineNumber int
	text       string
}

// BuildIndex scans all workspace Markdown notes (honoring excludedFolders) and returns a
// comprehensive index of Markdown tasks with metadata, sub-task hierarchy, and summary counts.
func BuildIndex(ws *workspace.Workspace, peopleFolder string, excludedFolders []string) (*TasksIndex, error) {
	return buildIndexAt(ws, peopleFolder, excludedFolders, time.Now())
}

func buildIndexAt(ws *workspace.Workspace, peopleFolder string, excludedFolders []string, now time.Time) (*TasksIndex, error) {
	normExcluded := NormalizeExcludedFolders(excludedFolders)
	excludedSet := make(map[string]struct{}, len(normExcluded))
	for _, f := range normExcluded {
		excludedSet[strings.ToLower(f)] = struct{}{}
	}

	idx := &TasksIndex{
		Tasks:           []TaskItem{},
		Folders:         []string{},
		Tags:            []string{},
		ExcludedFolders: normExcluded,
	}

	if ws == nil {
		return idx, nil
	}

	todayStr := now.Format("2006-01-02")
	peopleMap := people.DiscoverPeopleMap(ws, peopleFolder)

	folderSet := make(map[string]struct{})
	tagSet := make(map[string]struct{})

	_ = filepath.WalkDir(ws.Root, func(absPath string, d os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return nil
		}
		name := d.Name()
		if absPath != ws.Root {
			if strings.HasPrefix(name, ".") || name == "node_modules" || name == "dist" || name == "vendor" {
				if d.IsDir() {
					return filepath.SkipDir
				}
				return nil
			}
		}

		relOS, relErr := filepath.Rel(ws.Root, absPath)
		if relErr != nil {
			return nil
		}
		relPath := filepath.ToSlash(relOS)

		if d.IsDir() {
			if absPath != ws.Root {
				if _, skip := excludedSet[strings.ToLower(relPath)]; skip {
					return filepath.SkipDir
				}
			}
			return nil
		}

		if !isMarkdownFile(relPath) {
			return nil
		}

		info, infoErr := d.Info()
		modTime := ""
		if infoErr == nil {
			modTime = info.ModTime().UTC().Format(time.RFC3339)
		}

		rawBytes, readErr := os.ReadFile(absPath)
		if readErr != nil {
			return nil
		}

		normalized := strings.ReplaceAll(string(rawBytes), "\r\n", "\n")
		lines := strings.Split(normalized, "\n")
		startLineIdx := skipFrontmatterLineCount(lines)

		noteTitle := filenameStem(relPath)
		noteFolder := path.Dir(relPath)
		if noteFolder == "." {
			noteFolder = ""
		}

		inFence := false
		var fenceChar byte
		fenceLen := 0
		currentSection := ""
		var stack []taskStackEntry

		for i := startLineIdx; i < len(lines); i++ {
			line := lines[i]
			trimmedLead := strings.TrimLeft(line, " ")
			leadingSpaces := len(line) - len(trimmedLead)

			if leadingSpaces <= 3 && (strings.HasPrefix(trimmedLead, "```") || strings.HasPrefix(trimmedLead, "~~~")) {
				ch := trimmedLead[0]
				runLen := 0
				for runLen < len(trimmedLead) && trimmedLead[runLen] == ch {
					runLen++
				}
				if !inFence {
					inFence = true
					fenceChar = ch
					fenceLen = runLen
				} else if ch == fenceChar && runLen >= fenceLen && strings.TrimSpace(trimmedLead[runLen:]) == "" {
					inFence = false
				}
				continue
			}
			if inFence {
				continue
			}

			if hm := headingRe.FindStringSubmatch(line); hm != nil {
				currentSection = strings.TrimSpace(hm[2])
				stack = stack[:0]
				continue
			}

			tm := taskLineRe.FindStringSubmatch(line)
			if tm == nil {
				// Blank lines keep the current list stack open (supports loose task lists).
				if strings.TrimSpace(line) != "" {
					trimmedAny := strings.TrimLeft(line, " \t")
					lineIndent := visualIndent(line[:len(line)-len(trimmedAny)])
					for len(stack) > 0 && stack[len(stack)-1].indent >= lineIndent {
						stack = stack[:len(stack)-1]
					}
				}
				continue
			}

			indent := visualIndent(tm[1])
			done := tm[2] == "x" || tm[2] == "X"
			body := ""
			if len(tm) >= 4 {
				body = strings.TrimSpace(tm[3])
			}

			for len(stack) > 0 && stack[len(stack)-1].indent >= indent {
				stack = stack[:len(stack)-1]
			}

			indentLevel := len(stack)
			parentLine := 0
			parentText := ""
			if indentLevel > 0 {
				parent := stack[len(stack)-1]
				parentLine = parent.lineNumber
				parentText = parent.text
			}

			masked := maskProtectedSpans(body)
			dueDate := extractDueDate(masked)
			priority := extractPriority(masked)
			tags := extractTags(masked)
			cleanText := cleanTaskDisplayText(body)
			if cleanText == "" {
				cleanText = body
			}

			// Resolve @person mentions on this task line.
			var taskPeople []TaskPersonRef
			if len(peopleMap) > 0 {
				dests := people.ExtractInlineLinkDestinations(line)
				seenPeople := make(map[string]struct{})
				for _, dest := range dests {
					resolved, ok := people.ResolveLinkToWorkspacePath(relPath, dest)
					if !ok {
						continue
					}
					pRef, exists := peopleMap[strings.ToLower(resolved)]
					if !exists {
						continue
					}
					if _, dup := seenPeople[pRef.Path]; dup {
						continue
					}
					seenPeople[pRef.Path] = struct{}{}
					taskPeople = append(taskPeople, TaskPersonRef{
						Path: pRef.Path,
						Name: pRef.Name,
					})
				}
			}
			if taskPeople == nil {
				taskPeople = []TaskPersonRef{}
			}

			item := TaskItem{
				ID:          fmt.Sprintf("%s:%d", relPath, i+1),
				NotePath:    relPath,
				NoteTitle:   noteTitle,
				Folder:      noteFolder,
				LineNumber:  i + 1,
				RawLine:     strings.TrimSpace(line),
				Text:        cleanText,
				Section:     currentSection,
				Done:        done,
				DueDate:     dueDate,
				Priority:    priority,
				Tags:        tags,
				People:      taskPeople,
				IndentLevel: indentLevel,
				ParentLine:  parentLine,
				ParentText:  parentText,
				NoteModTime: modTime,
			}

			idx.Tasks = append(idx.Tasks, item)
			idx.TotalCount++
			if done {
				idx.DoneCount++
			} else {
				idx.OpenCount++
				if dueDate != "" {
					if dueDate < todayStr {
						idx.OverdueCount++
					} else if dueDate == todayStr {
						idx.DueTodayCount++
					}
				}
			}

			if noteFolder != "" {
				folderSet[noteFolder] = struct{}{}
			}
			for _, t := range tags {
				tagSet[t] = struct{}{}
			}

			stack = append(stack, taskStackEntry{
				indent:     indent,
				lineNumber: i + 1,
				text:       cleanText,
			})
		}

		return nil
	})

	// Default backend order: recently modified note descending, then note path, then line number.
	sort.Slice(idx.Tasks, func(i, j int) bool {
		if idx.Tasks[i].NoteModTime != idx.Tasks[j].NoteModTime {
			return idx.Tasks[i].NoteModTime > idx.Tasks[j].NoteModTime
		}
		if idx.Tasks[i].NotePath != idx.Tasks[j].NotePath {
			return idx.Tasks[i].NotePath < idx.Tasks[j].NotePath
		}
		return idx.Tasks[i].LineNumber < idx.Tasks[j].LineNumber
	})

	for f := range folderSet {
		idx.Folders = append(idx.Folders, f)
	}
	sort.Strings(idx.Folders)

	for t := range tagSet {
		idx.Tags = append(idx.Tags, t)
	}
	sort.Strings(idx.Tags)

	return idx, nil
}
