package people

import (
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/sasch/agy-md-editor/internal/workspace"
)

const DefaultPeopleFolder = "People"

var (
	schemeRe   = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9+.-]*:`)
	headingRe  = regexp.MustCompile(`^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$`)
	taskLineRe = regexp.MustCompile(`^(\s*(?:[-*+]|\d+\.)\s+)\[([ xX])\](\s+.*)$`)
)

// NormalizePeopleFolder cleans and normalizes the workspace-relative People folder path.
func NormalizePeopleFolder(raw string) string {
	cleaned := strings.ReplaceAll(strings.TrimSpace(raw), "\\", "/")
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
		return DefaultPeopleFolder
	}
	return strings.Join(safe, "/")
}

func isMarkdownFile(relPath string) bool {
	lower := strings.ToLower(relPath)
	if strings.HasSuffix(lower, ".excalidraw.md") {
		return false
	}
	return strings.HasSuffix(lower, ".md") || strings.HasSuffix(lower, ".markdown")
}

func isExternalOrAnchor(dest string) bool {
	if dest == "" || strings.HasPrefix(dest, "#") || strings.HasPrefix(dest, "//") {
		return true
	}
	return schemeRe.MatchString(dest)
}

func splitDestSuffix(dest string) (string, string) {
	idx := strings.IndexAny(dest, "?#")
	if idx == -1 {
		return dest, ""
	}
	return dest[:idx], dest[idx:]
}

func resolveLinkToWorkspacePath(noteRelPath, rawDest string) (string, bool) {
	inner := strings.TrimSpace(rawDest)
	if len(inner) >= 2 && inner[0] == '<' && inner[len(inner)-1] == '>' {
		inner = inner[1 : len(inner)-1]
	}
	if isExternalOrAnchor(inner) {
		return "", false
	}
	pathPart, _ := splitDestSuffix(inner)
	if pathPart == "" {
		return "", false
	}
	decoded, err := url.PathUnescape(pathPart)
	if err != nil {
		decoded = pathPart
	}
	decoded = strings.ReplaceAll(decoded, "\\", "/")

	if strings.HasPrefix(decoded, "/") {
		cleaned := path.Clean(strings.TrimPrefix(decoded, "/"))
		if cleaned == "." || strings.HasPrefix(cleaned, "..") {
			return "", false
		}
		return cleaned, true
	}

	noteDir := path.Dir(noteRelPath)
	if noteDir == "." {
		noteDir = ""
	}
	resolved := path.Clean(path.Join(noteDir, decoded))
	if resolved == "." || resolved == ".." || strings.HasPrefix(resolved, "../") {
		return "", false
	}
	return resolved, true
}

// parseInlineLinkDest locates the destination span inside `(...)` starting at openParenIdx.
func parseInlineLinkDest(line string, openParenIdx int) (int, int, bool) {
	n := len(line)
	j := openParenIdx + 1
	for j < n && (line[j] == ' ' || line[j] == '\t') {
		j++
	}
	if j >= n || line[j] == ')' {
		return 0, 0, false
	}

	start := j
	if line[j] == '<' {
		j++
		for j < n {
			if line[j] == '\\' && j+1 < n {
				j += 2
				continue
			}
			if line[j] == '>' {
				return start, j + 1, true
			}
			j++
		}
		return 0, 0, false
	}

	parenDepth := 0
	for j < n {
		c := line[j]
		if c == '\\' && j+1 < n {
			j += 2
			continue
		}
		if c == ' ' || c == '\t' {
			break
		}
		if c == '(' {
			parenDepth++
		} else if c == ')' {
			if parenDepth == 0 {
				break
			}
			parenDepth--
		}
		j++
	}
	if j == start {
		return 0, 0, false
	}
	return start, j, true
}

type bracketState struct {
	isImage bool
}

// extractInlineLinkDestinations returns all non-image Markdown link destinations on a single line,
// skipping escaped characters and inline code spans.
func extractInlineLinkDestinations(line string) []string {
	var dests []string
	var stack []bracketState
	n := len(line)
	i := 0

	for i < n {
		ch := line[i]
		if ch == '\\' && i+1 < n {
			i += 2
			continue
		}
		if ch == '`' {
			ticks := 0
			for i+ticks < n && line[i+ticks] == '`' {
				ticks++
			}
			closeSeq := strings.Repeat("`", ticks)
			closeIdx := strings.Index(line[i+ticks:], closeSeq)
			if closeIdx != -1 {
				i = i + ticks + closeIdx + ticks
				continue
			}
			i += ticks
			continue
		}
		if ch == '!' && i+1 < n && line[i+1] == '[' {
			stack = append(stack, bracketState{isImage: true})
			i += 2
			continue
		}
		if ch == '[' {
			stack = append(stack, bracketState{isImage: false})
			i++
			continue
		}
		if ch == ']' && len(stack) > 0 {
			entry := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			i++
			if !entry.isImage && i < n && line[i] == '(' {
				destStart, destEnd, ok := parseInlineLinkDest(line, i)
				if ok {
					dests = append(dests, line[destStart:destEnd])
					i = destEnd
				}
			}
			continue
		}
		i++
	}
	return dests
}

type pairKey struct {
	a string
	b string
}

func makePairKey(p1, p2 string) pairKey {
	if p1 < p2 {
		return pairKey{a: p1, b: p2}
	}
	return pairKey{a: p2, b: p1}
}

// ResolveLinkToWorkspacePath resolves a Markdown link destination relative to a note path
// into a cleaned workspace-relative POSIX path.
func ResolveLinkToWorkspacePath(noteRelPath, rawDest string) (string, bool) {
	return resolveLinkToWorkspacePath(noteRelPath, rawDest)
}

// ExtractInlineLinkDestinations returns all non-image Markdown link destinations on a single line,
// skipping escaped characters and inline code spans.
func ExtractInlineLinkDestinations(line string) []string {
	return extractInlineLinkDestinations(line)
}

// PersonRef holds the canonical workspace-relative path and display name for a discovered person profile.
type PersonRef struct {
	Path string
	Name string
}

// DiscoverPeopleMap scans only the configured People folder and returns a lowercase-path keyed map
// of person profile references for fast mention resolution without re-scanning the entire workspace.
func DiscoverPeopleMap(ws *workspace.Workspace, peopleFolder string) map[string]PersonRef {
	result := make(map[string]PersonRef)
	if ws == nil {
		return result
	}
	folder := NormalizePeopleFolder(peopleFolder)
	peopleAbs, err := ws.ResolvePath(folder)
	if err != nil {
		return result
	}
	fi, statErr := os.Stat(peopleAbs)
	if statErr != nil || !fi.IsDir() {
		return result
	}
	_ = filepath.WalkDir(peopleAbs, func(absPath string, d os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return nil
		}
		name := d.Name()
		if absPath != peopleAbs && strings.HasPrefix(name, ".") {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if d.IsDir() {
			return nil
		}
		relOS, relErr := filepath.Rel(ws.Root, absPath)
		if relErr != nil {
			return nil
		}
		relPath := filepath.ToSlash(relOS)
		if !isMarkdownFile(relPath) {
			return nil
		}
		rawBytes, readErr := os.ReadFile(absPath)
		if readErr != nil {
			return nil
		}
		meta := parsePersonMetadata(string(rawBytes), relPath)
		result[strings.ToLower(relPath)] = PersonRef{
			Path: relPath,
			Name: meta.Name,
		}
		return nil
	})
	return result
}

// BuildIndex scans the workspace's People folder and all Markdown notes to compute
// the people directory, per-person backlinks/tasks, and the co-mention relationship graph.
func BuildIndex(ws *workspace.Workspace, peopleFolder string) (*PeopleIndex, map[string]*PersonDetail, error) {
	folder := NormalizePeopleFolder(peopleFolder)
	index := &PeopleIndex{
		Folder: folder,
		People: []Person{},
		Nodes:  []GraphNode{},
		Edges:  []GraphEdge{},
	}
	details := make(map[string]*PersonDetail)

	if ws == nil {
		return index, details, nil
	}

	peopleAbs, err := ws.ResolvePath(folder)
	if err != nil {
		return index, details, err
	}

	personByLowerPath := make(map[string]*Person)
	noteSetsByPerson := make(map[string]map[string]struct{})

	// 1. Discover all person profile notes inside <peopleFolder>/
	if fi, statErr := os.Stat(peopleAbs); statErr == nil && fi.IsDir() {
		_ = filepath.WalkDir(peopleAbs, func(absPath string, d os.DirEntry, walkErr error) error {
			if walkErr != nil {
				return nil
			}
			name := d.Name()
			if absPath != peopleAbs && strings.HasPrefix(name, ".") {
				if d.IsDir() {
					return filepath.SkipDir
				}
				return nil
			}
			if d.IsDir() {
				return nil
			}

			relOS, relErr := filepath.Rel(ws.Root, absPath)
			if relErr != nil {
				return nil
			}
			relPath := filepath.ToSlash(relOS)
			if !isMarkdownFile(relPath) {
				return nil
			}

			rawBytes, readErr := os.ReadFile(absPath)
			if readErr != nil {
				return nil
			}

			meta := parsePersonMetadata(string(rawBytes), relPath)
			p := &Person{
				Path:    relPath,
				Name:    meta.Name,
				Role:    meta.Role,
				Org:     meta.Org,
				Email:   meta.Email,
				Aliases: meta.Aliases,
				Tags:    meta.Tags,
			}
			lowerKey := strings.ToLower(relPath)
			personByLowerPath[lowerKey] = p
			noteSetsByPerson[relPath] = make(map[string]struct{})
			details[relPath] = &PersonDetail{
				Mentions:   []PersonMention{},
				Tasks:      []PersonMention{},
				CoMentions: []CoMention{},
			}
			return nil
		})
	}

	if len(personByLowerPath) == 0 {
		return index, details, nil
	}

	// Track pairwise shared notes for the co-mention graph
	pairNotes := make(map[pairKey]map[string]struct{})

	// 2. Walk all workspace Markdown notes and extract mentions, tasks, and co-mentions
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
		if d.IsDir() {
			return nil
		}

		relOS, relErr := filepath.Rel(ws.Root, absPath)
		if relErr != nil {
			return nil
		}
		noteRel := filepath.ToSlash(relOS)
		if !isMarkdownFile(noteRel) {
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
		content := string(rawBytes)
		normalized := strings.ReplaceAll(content, "\r\n", "\n")
		_, _, hasFM, _, fmLineCount := splitFrontmatter(content)

		lines := strings.Split(normalized, "\n")
		noteTitle := filenameStem(noteRel)

		notePeople := make(map[string]struct{})
		// If this file is itself a person's profile note, linking another person inside it
		// creates a direct relationship edge between the profile owner and the linked person.
		selfPerson, isPersonProfile := personByLowerPath[strings.ToLower(noteRel)]

		inFence := false
		var fenceChar byte
		fenceLen := 0
		currentSection := ""

		startLineIdx := 0
		if hasFM {
			startLineIdx = fmLineCount
		}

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
			}

			dests := extractInlineLinkDestinations(line)
			if len(dests) == 0 {
				continue
			}

			isTask := false
			taskDone := false
			if tm := taskLineRe.FindStringSubmatch(line); tm != nil {
				isTask = true
				taskDone = tm[2] == "x" || tm[2] == "X"
			}

			seenOnLine := make(map[string]struct{})
			for _, dest := range dests {
				resolved, ok := resolveLinkToWorkspacePath(noteRel, dest)
				if !ok {
					continue
				}
				person, exists := personByLowerPath[strings.ToLower(resolved)]
				if !exists {
					continue
				}
				// Skip self-links inside a person's own profile note
				if isPersonProfile && strings.EqualFold(person.Path, selfPerson.Path) {
					continue
				}
				if _, dup := seenOnLine[person.Path]; dup {
					continue
				}
				seenOnLine[person.Path] = struct{}{}

				mention := PersonMention{
					NotePath:    noteRel,
					NoteTitle:   noteTitle,
					LineNumber:  i + 1,
					LineText:    strings.TrimSpace(line),
					Section:     currentSection,
					IsTask:      isTask,
					TaskDone:    taskDone,
					NoteModTime: modTime,
				}

				det := details[person.Path]
				det.Mentions = append(det.Mentions, mention)
				if isTask {
					det.Tasks = append(det.Tasks, mention)
					if taskDone {
						person.DoneTaskCount++
					} else {
						person.OpenTaskCount++
						index.TotalOpenTasks++
					}
				}

				person.MentionCount++
				index.TotalMentions++
				noteSetsByPerson[person.Path][noteRel] = struct{}{}
				if modTime > person.LastMentioned {
					person.LastMentioned = modTime
				}
				notePeople[person.Path] = struct{}{}
			}
		}

		// Include profile owner in co-mention pairs if their profile note references other people
		if isPersonProfile && len(notePeople) > 0 {
			notePeople[selfPerson.Path] = struct{}{}
		}

		if len(notePeople) >= 2 {
			paths := make([]string, 0, len(notePeople))
			for p := range notePeople {
				paths = append(paths, p)
			}
			sort.Strings(paths)
			for i := 0; i < len(paths); i++ {
				for j := i + 1; j < len(paths); j++ {
					pk := makePairKey(paths[i], paths[j])
					if pairNotes[pk] == nil {
						pairNotes[pk] = make(map[string]struct{})
					}
					pairNotes[pk][noteRel] = struct{}{}
				}
			}
		}

		return nil
	})

	// 3. Finalize person counts, graph nodes, and sorted lists
	personByPath := make(map[string]*Person, len(personByLowerPath))
	for _, p := range personByLowerPath {
		p.NoteCount = len(noteSetsByPerson[p.Path])
		personByPath[p.Path] = p
		index.People = append(index.People, *p)
	}

	sort.Slice(index.People, func(i, j int) bool {
		if index.People[i].MentionCount != index.People[j].MentionCount {
			return index.People[i].MentionCount > index.People[j].MentionCount
		}
		if index.People[i].OpenTaskCount != index.People[j].OpenTaskCount {
			return index.People[i].OpenTaskCount > index.People[j].OpenTaskCount
		}
		return strings.ToLower(index.People[i].Name) < strings.ToLower(index.People[j].Name)
	})

	for _, p := range index.People {
		index.Nodes = append(index.Nodes, GraphNode{
			ID:            p.Path,
			Name:          p.Name,
			Role:          p.Role,
			Org:           p.Org,
			Tags:          p.Tags,
			MentionCount:  p.MentionCount,
			OpenTaskCount: p.OpenTaskCount,
		})
	}

	// 4. Build graph edges and per-person CoMentions
	for pk, noteSet := range pairNotes {
		shared := make([]string, 0, len(noteSet))
		for n := range noteSet {
			shared = append(shared, n)
		}
		sort.Strings(shared)

		index.Edges = append(index.Edges, GraphEdge{
			Source:      pk.a,
			Target:      pk.b,
			Weight:      len(shared),
			SharedNotes: shared,
		})

		if pB, ok := personByPath[pk.b]; ok && details[pk.a] != nil {
			details[pk.a].CoMentions = append(details[pk.a].CoMentions, CoMention{
				PersonPath:  pB.Path,
				PersonName:  pB.Name,
				Role:        pB.Role,
				Org:         pB.Org,
				SharedNotes: shared,
				Weight:      len(shared),
			})
		}
		if pA, ok := personByPath[pk.a]; ok && details[pk.b] != nil {
			details[pk.b].CoMentions = append(details[pk.b].CoMentions, CoMention{
				PersonPath:  pA.Path,
				PersonName:  pA.Name,
				Role:        pA.Role,
				Org:         pA.Org,
				SharedNotes: shared,
				Weight:      len(shared),
			})
		}
	}

	sort.Slice(index.Edges, func(i, j int) bool {
		if index.Edges[i].Weight != index.Edges[j].Weight {
			return index.Edges[i].Weight > index.Edges[j].Weight
		}
		if index.Edges[i].Source != index.Edges[j].Source {
			return index.Edges[i].Source < index.Edges[j].Source
		}
		return index.Edges[i].Target < index.Edges[j].Target
	})

	for pPath, det := range details {
		if p, ok := personByPath[pPath]; ok {
			det.Person = *p
		}

		sort.Slice(det.Mentions, func(i, j int) bool {
			if det.Mentions[i].NoteModTime != det.Mentions[j].NoteModTime {
				return det.Mentions[i].NoteModTime > det.Mentions[j].NoteModTime
			}
			if det.Mentions[i].NotePath != det.Mentions[j].NotePath {
				return det.Mentions[i].NotePath < det.Mentions[j].NotePath
			}
			return det.Mentions[i].LineNumber < det.Mentions[j].LineNumber
		})

		sort.Slice(det.Tasks, func(i, j int) bool {
			if det.Tasks[i].TaskDone != det.Tasks[j].TaskDone {
				return !det.Tasks[i].TaskDone
			}
			if det.Tasks[i].NoteModTime != det.Tasks[j].NoteModTime {
				return det.Tasks[i].NoteModTime > det.Tasks[j].NoteModTime
			}
			if det.Tasks[i].NotePath != det.Tasks[j].NotePath {
				return det.Tasks[i].NotePath < det.Tasks[j].NotePath
			}
			return det.Tasks[i].LineNumber < det.Tasks[j].LineNumber
		})

		sort.Slice(det.CoMentions, func(i, j int) bool {
			if det.CoMentions[i].Weight != det.CoMentions[j].Weight {
				return det.CoMentions[i].Weight > det.CoMentions[j].Weight
			}
			return strings.ToLower(det.CoMentions[i].PersonName) < strings.ToLower(det.CoMentions[j].PersonName)
		})
	}

	return index, details, nil
}
