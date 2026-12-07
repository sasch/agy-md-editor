package workspace

import (
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
)

// MoveResult describes the outcome of moving or renaming an item, including
// any Markdown files whose relative links were updated.
type MoveResult struct {
	OldPath      string   `json:"oldPath"`
	NewPath      string   `json:"newPath"`
	IsDir        bool     `json:"isDir"`
	UpdatedFiles []string `json:"updatedFiles"`
	UpdatedLinks int      `json:"updatedLinks"`
}

var (
	schemeRe  = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9+.-]*:`)
	refDefRe  = regexp.MustCompile(`^(\s{0,3}\[[^\]]+\]:\s*)(<[^>]+>|\S+)(.*)$`)
)

func isMarkdownFile(relPath string) bool {
	lower := strings.ToLower(relPath)
	if strings.HasSuffix(lower, ".excalidraw.md") {
		return false
	}
	return strings.HasSuffix(lower, ".md") || strings.HasSuffix(lower, ".markdown")
}

func mapMovedPath(p, oldRel, newRel string, isDir bool) (string, bool) {
	if !isDir {
		if p == oldRel {
			return newRel, true
		}
		return p, false
	}
	if p == oldRel {
		return newRel, true
	}
	prefix := oldRel + "/"
	if strings.HasPrefix(p, prefix) {
		return newRel + p[len(oldRel):], true
	}
	return p, false
}

func unmapMovedPath(p, oldRel, newRel string, isDir bool) (string, bool) {
	if !isDir {
		if p == newRel {
			return oldRel, true
		}
		return p, false
	}
	if p == newRel {
		return oldRel, true
	}
	prefix := newRel + "/"
	if strings.HasPrefix(p, prefix) {
		return oldRel + p[len(newRel):], true
	}
	return p, false
}

// computeRelativeLink computes a POSIX relative link from fromFilePath to toFilePath
// (both workspace-relative slash paths).
func computeRelativeLink(fromFilePath, toFilePath string) string {
	fromDir := path.Dir(fromFilePath)
	if fromDir == "." {
		fromDir = ""
	}

	var fromParts []string
	if fromDir != "" {
		fromParts = strings.Split(fromDir, "/")
	}
	toParts := strings.Split(toFilePath, "/")

	common := 0
	for common < len(fromParts) && common < len(toParts)-1 && fromParts[common] == toParts[common] {
		common++
	}

	var rel []string
	for i := 0; i < len(fromParts)-common; i++ {
		rel = append(rel, "..")
	}
	rel = append(rel, toParts[common:]...)
	return strings.Join(rel, "/")
}

// encodeMarkdownLinkPath encodes spaces and special characters in each path segment
// similarly to JavaScript's encodeURI, while keeping slashes and common filename chars readable.
func encodeMarkdownLinkPath(p string) string {
	parts := strings.Split(p, "/")
	for i, seg := range parts {
		if seg == "." || seg == ".." || seg == "" {
			continue
		}
		// url.PathEscape encodes spaces as %20 and leaves unreserved chars intact
		escaped := url.PathEscape(seg)
		// Keep common safe markdown filename chars unescaped like encodeURI does
		escaped = strings.ReplaceAll(escaped, "%28", "(")
		escaped = strings.ReplaceAll(escaped, "%29", ")")
		escaped = strings.ReplaceAll(escaped, "%27", "'")
		escaped = strings.ReplaceAll(escaped, "%21", "!")
		escaped = strings.ReplaceAll(escaped, "%2C", ",")
		escaped = strings.ReplaceAll(escaped, "%2B", "+")
		escaped = strings.ReplaceAll(escaped, "%3D", "=")
		escaped = strings.ReplaceAll(escaped, "%40", "@")
		parts[i] = escaped
	}
	return strings.Join(parts, "/")
}

// splitDestSuffix splits a link destination into its path part and optional ?query/#fragment suffix.
func splitDestSuffix(dest string) (string, string) {
	idx := strings.IndexAny(dest, "?#")
	if idx == -1 {
		return dest, ""
	}
	return dest[:idx], dest[idx:]
}

func isExternalOrAnchor(dest string) bool {
	if dest == "" || strings.HasPrefix(dest, "#") || strings.HasPrefix(dest, "//") {
		return true
	}
	return schemeRe.MatchString(dest)
}

// rewriteLinksAfterMove scans all Markdown files in the workspace and updates
// incoming and outgoing standard Markdown links affected by moving oldRel -> newRel.
func (w *Workspace) rewriteLinksAfterMove(oldRel, newRel string, isDir bool) ([]string, int, error) {
	var updatedFiles []string
	totalLinks := 0

	err := filepath.WalkDir(w.Root, func(absPath string, d os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return nil
		}
		name := d.Name()
		if absPath != w.Root {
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

		relOS, err := filepath.Rel(w.Root, absPath)
		if err != nil {
			return nil
		}
		curRel := filepath.ToSlash(relOS)
		if !isMarkdownFile(curRel) {
			return nil
		}

		rawBytes, err := os.ReadFile(absPath)
		if err != nil {
			return nil
		}
		original := string(rawBytes)

		prevRel, fileMoved := unmapMovedPath(curRel, oldRel, newRel, isDir)
		rewritten, count := w.rewriteMarkdownContent(original, prevRel, curRel, fileMoved, oldRel, newRel, isDir)
		if count > 0 && rewritten != original {
			if err := os.WriteFile(absPath, []byte(rewritten), 0644); err != nil {
				return err
			}
			updatedFiles = append(updatedFiles, curRel)
			totalLinks += count
		}
		return nil
	})

	if updatedFiles == nil {
		updatedFiles = []string{}
	}
	return updatedFiles, totalLinks, err
}

func (w *Workspace) rewriteMarkdownContent(content, prevFile, curFile string, fileMoved bool, oldRel, newRel string, isDir bool) (string, int) {
	// Split while keeping exact line endings (\n or \r\n)
	lines := strings.SplitAfter(content, "\n")
	var out strings.Builder
	out.Grow(len(content))

	inFence := false
	var fenceChar byte
	fenceLen := 0
	totalUpdated := 0

	for _, fullLine := range lines {
		lineEnding := ""
		line := fullLine
		if strings.HasSuffix(line, "\r\n") {
			lineEnding = "\r\n"
			line = line[:len(line)-2]
		} else if strings.HasSuffix(line, "\n") {
			lineEnding = "\n"
			line = line[:len(line)-1]
		}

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
			out.WriteString(fullLine)
			continue
		}

		if inFence {
			out.WriteString(fullLine)
			continue
		}

		// Handle reference-style link definition: [label]: destination "optional title"
		if m := refDefRe.FindStringSubmatchIndex(line); m != nil {
			rawDest := line[m[4]:m[5]]
			newDest, changed := w.rewriteSingleDestination(rawDest, false, prevFile, curFile, fileMoved, oldRel, newRel, isDir)
			if changed {
				out.WriteString(line[:m[4]])
				out.WriteString(newDest)
				out.WriteString(line[m[5]:])
				out.WriteString(lineEnding)
				totalUpdated++
				continue
			}
		}

		rewrittenLine, count := w.rewriteInlineLinksInLine(line, prevFile, curFile, fileMoved, oldRel, newRel, isDir)
		totalUpdated += count
		out.WriteString(rewrittenLine)
		out.WriteString(lineEnding)
	}

	return out.String(), totalUpdated
}

type bracketEntry struct {
	isImage bool
}

func (w *Workspace) rewriteInlineLinksInLine(line, prevFile, curFile string, fileMoved bool, oldRel, newRel string, isDir bool) (string, int) {
	n := len(line)
	var out strings.Builder
	out.Grow(n)

	var stack []bracketEntry
	updated := 0
	i := 0

	for i < n {
		ch := line[i]

		// Skip escaped characters
		if ch == '\\' && i+1 < n {
			out.WriteString(line[i : i+2])
			i += 2
			continue
		}

		// Skip inline code spans (`...` or ``...``)
		if ch == '`' {
			ticks := 0
			for i+ticks < n && line[i+ticks] == '`' {
				ticks++
			}
			closeSeq := strings.Repeat("`", ticks)
			closeIdx := strings.Index(line[i+ticks:], closeSeq)
			if closeIdx != -1 {
				end := i + ticks + closeIdx + ticks
				out.WriteString(line[i:end])
				i = end
				continue
			}
			out.WriteString(line[i : i+ticks])
			i += ticks
			continue
		}

		if ch == '!' && i+1 < n && line[i+1] == '[' {
			stack = append(stack, bracketEntry{isImage: true})
			out.WriteString("![")
			i += 2
			continue
		}

		if ch == '[' {
			stack = append(stack, bracketEntry{isImage: false})
			out.WriteByte('[')
			i++
			continue
		}

		if ch == ']' && len(stack) > 0 {
			entry := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			out.WriteByte(']')
			i++

			// Check for inline destination: ](...)
			if i < n && line[i] == '(' {
				destStart, destEnd, ok := parseInlineLinkDest(line, i)
				if ok {
					rawDest := line[destStart:destEnd]
					newDest, changed := w.rewriteSingleDestination(rawDest, entry.isImage, prevFile, curFile, fileMoved, oldRel, newRel, isDir)
					if changed {
						out.WriteString(line[i:destStart])
						out.WriteString(newDest)
						i = destEnd
						updated++
						continue
					}
				}
			}
			continue
		}

		out.WriteByte(ch)
		i++
	}

	return out.String(), updated
}

// parseInlineLinkDest locates the destination span inside `(...)` starting at openParenIdx.
// It supports angle-bracket destinations `<path with spaces>` and balanced parentheses in paths.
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

func (w *Workspace) rewriteSingleDestination(rawDest string, isImage bool, prevFile, curFile string, fileMoved bool, oldRel, newRel string, isDir bool) (string, bool) {
	hadAngle := false
	inner := rawDest
	if len(inner) >= 2 && inner[0] == '<' && inner[len(inner)-1] == '>' {
		hadAngle = true
		inner = inner[1 : len(inner)-1]
	}

	if isExternalOrAnchor(inner) {
		return rawDest, false
	}

	pathPart, suffix := splitDestSuffix(inner)
	if pathPart == "" {
		return rawDest, false
	}

	decodedPath, err := url.PathUnescape(pathPart)
	if err != nil {
		decodedPath = pathPart
	}

	hadLeadingDotSlash := strings.HasPrefix(decodedPath, "./")
	isRootSlash := strings.HasPrefix(decodedPath, "/")

	// Case 1: Workspace-root-relative path starting with `/` (e.g. `/docs/note.md`)
	if isRootSlash {
		cleaned := path.Clean(strings.TrimPrefix(decodedPath, "/"))
		if cleaned == "." || strings.HasPrefix(cleaned, "..") {
			return rawDest, false
		}
		newTarget, targetMoved := mapMovedPath(cleaned, oldRel, newRel, isDir)
		if !targetMoved {
			return rawDest, false
		}
		formatted := formatDestPath("/"+newTarget, suffix, hadAngle)
		if formatted == rawDest {
			return rawDest, false
		}
		return formatted, true
	}

	// Case 2: Workspace-root-relative asset path (e.g. `assets/foo.png` inserted by editor paste)
	cleanedRaw := path.Clean(decodedPath)
	prevDir := path.Dir(prevFile)
	if prevDir == "." {
		prevDir = ""
	}
	relResolved := path.Clean(path.Join(prevDir, decodedPath))
	relEscapes := relResolved == ".." || strings.HasPrefix(relResolved, "../")

	if !hadLeadingDotSlash && !strings.HasPrefix(decodedPath, "../") && isImage && strings.HasPrefix(cleanedRaw, "assets/") {
		// In AGY MD Editor, `assets/...` image paths are always resolved from workspace root by AssetHandler.
		// Only rewrite if the asset itself moved, keeping it workspace-root-relative.
		if newRootTarget, rootTargetMoved := mapMovedPath(cleanedRaw, oldRel, newRel, isDir); rootTargetMoved {
			formatted := formatDestPath(newRootTarget, suffix, hadAngle)
			if formatted == rawDest {
				return rawDest, false
			}
			return formatted, true
		}
		return rawDest, false
	}

	if relEscapes {
		return rawDest, false
	}

	newTarget, targetMoved := mapMovedPath(relResolved, oldRel, newRel, isDir)

	if !targetMoved && !fileMoved {
		return rawDest, false
	}

	// If only the current file moved (outgoing link), verify the resolved target actually exists
	// on disk so we never corrupt root-relative paths like `assets/image.png` or broken prose links.
	if fileMoved && !targetMoved {
		targetAbs := filepath.Join(w.Root, filepath.FromSlash(newTarget))
		if _, statErr := os.Stat(targetAbs); statErr != nil {
			return rawDest, false
		}
	}

	newRelLink := computeRelativeLink(curFile, newTarget)
	if hadLeadingDotSlash && !strings.HasPrefix(newRelLink, "../") && !strings.HasPrefix(newRelLink, "./") {
		newRelLink = "./" + newRelLink
	}

	formatted := formatDestPath(newRelLink, suffix, hadAngle)
	if formatted == rawDest {
		return rawDest, false
	}
	return formatted, true
}

func formatDestPath(p, suffix string, hadAngle bool) string {
	if hadAngle {
		return "<" + p + suffix + ">"
	}
	return encodeMarkdownLinkPath(p) + suffix
}
