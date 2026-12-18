package people

import (
	"fmt"
	"os"
	"path"
	"regexp"
	"strings"

	"github.com/sasch/agy-md-editor/internal/workspace"
)

var (
	unsafeFilenameRe = regexp.MustCompile(`[<>:"/\\|?*\x00-\x1f]+`)
	multiSpaceRe     = regexp.MustCompile(`\s+`)
)

// sanitizePersonFilename turns a person's display name into a cross-platform safe filename stem.
func sanitizePersonFilename(name string) string {
	clean := unsafeFilenameRe.ReplaceAllString(name, " ")
	clean = multiSpaceRe.ReplaceAllString(clean, " ")
	clean = strings.TrimSpace(clean)
	clean = strings.Trim(clean, ".")
	clean = strings.TrimSpace(clean)
	if len(clean) > 100 {
		clean = strings.TrimSpace(clean[:100])
	}
	return clean
}

// CreatePerson creates a new Markdown profile inside <peopleFolder>/ with YAML frontmatter.
func CreatePerson(ws *workspace.Workspace, peopleFolder string, input PersonInput) (*Person, error) {
	if ws == nil {
		return nil, fmt.Errorf("no workspace open")
	}

	name := strings.TrimSpace(input.Name)
	if name == "" {
		return nil, fmt.Errorf("person name cannot be empty")
	}

	stem := sanitizePersonFilename(name)
	if stem == "" {
		return nil, fmt.Errorf("person name contains no valid filename characters")
	}

	folder := NormalizePeopleFolder(peopleFolder)
	relPath := path.Join(folder, stem+".md")

	absPath, err := ws.ResolvePath(relPath)
	if err != nil {
		return nil, err
	}
	if _, statErr := os.Stat(absPath); statErr == nil {
		return nil, fmt.Errorf("a person file already exists at %s", relPath)
	}

	content := buildPersonTemplate(input)
	if err := ws.WriteFile(relPath, content); err != nil {
		return nil, err
	}

	meta := parsePersonMetadata(content, relPath)
	return &Person{
		Path:    relPath,
		Name:    meta.Name,
		Role:    meta.Role,
		Org:     meta.Org,
		Email:   meta.Email,
		Aliases: meta.Aliases,
		Tags:    meta.Tags,
	}, nil
}

// UpdatePersonMetadata updates a person profile's YAML frontmatter in place while preserving
// any unknown frontmatter keys and the note body.
func UpdatePersonMetadata(ws *workspace.Workspace, personPath string, input PersonInput) (*Person, error) {
	if ws == nil {
		return nil, fmt.Errorf("no workspace open")
	}

	cleanRel := strings.ReplaceAll(strings.TrimSpace(personPath), "\\", "/")
	if cleanRel == "" {
		return nil, fmt.Errorf("person path cannot be empty")
	}
	if strings.TrimSpace(input.Name) == "" {
		return nil, fmt.Errorf("person name cannot be empty")
	}

	existing, err := ws.ReadFile(cleanRel)
	if err != nil {
		return nil, err
	}

	updatedContent := updatePersonFrontmatter(existing, input)
	if err := ws.WriteFile(cleanRel, updatedContent); err != nil {
		return nil, err
	}

	meta := parsePersonMetadata(updatedContent, cleanRel)
	return &Person{
		Path:    cleanRel,
		Name:    meta.Name,
		Role:    meta.Role,
		Org:     meta.Org,
		Email:   meta.Email,
		Aliases: meta.Aliases,
		Tags:    meta.Tags,
	}, nil
}

// ToggleTaskLine toggles a Markdown task checkbox (`[ ]` <-> `[x]`) on a specific 1-based line
// in a workspace note, preserving exact indentation and CRLF/LF line endings.
func ToggleTaskLine(ws *workspace.Workspace, notePath string, lineNumber int) (bool, error) {
	if ws == nil {
		return false, fmt.Errorf("no workspace open")
	}
	if lineNumber < 1 {
		return false, fmt.Errorf("invalid line number %d", lineNumber)
	}

	cleanRel := strings.ReplaceAll(strings.TrimSpace(notePath), "\\", "/")
	content, err := ws.ReadFile(cleanRel)
	if err != nil {
		return false, err
	}

	lines := strings.SplitAfter(content, "\n")
	if lineNumber > len(lines) {
		return false, fmt.Errorf("line %d out of range (file has %d lines)", lineNumber, len(lines))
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

	m := taskLineRe.FindStringSubmatch(body)
	if m == nil {
		return false, fmt.Errorf("line %d in %s is no longer a Markdown task item", lineNumber, cleanRel)
	}

	wasDone := m[2] == "x" || m[2] == "X"
	nextDone := !wasDone
	nextCheck := " "
	if nextDone {
		nextCheck = "x"
	}

	lines[lineNumber-1] = m[1] + "[" + nextCheck + "]" + m[3] + lineEnding
	if err := ws.WriteFile(cleanRel, strings.Join(lines, "")); err != nil {
		return false, err
	}

	return nextDone, nil
}
