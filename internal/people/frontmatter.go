package people

import (
	"fmt"
	"path"
	"strings"
)

// parsedMetadata holds the structured fields extracted from a person note's YAML frontmatter.
type parsedMetadata struct {
	Name    string
	Role    string
	Org     string
	Email   string
	Aliases []string
	Tags    []string
}

// splitFrontmatter separates leading YAML frontmatter (--- ... ---) from the Markdown body.
// It returns raw frontmatter lines (without delimiters), body text, whether frontmatter existed,
// the line ending style ("\n" or "\r\n"), and the number of lines consumed by the frontmatter block.
func splitFrontmatter(content string) (fmLines []string, body string, hasFM bool, eol string, fmLineCount int) {
	eol = "\n"
	if strings.Contains(content, "\r\n") {
		eol = "\r\n"
	}

	normalized := strings.ReplaceAll(content, "\r\n", "\n")
	if !strings.HasPrefix(normalized, "---\n") && normalized != "---" {
		return nil, content, false, eol, 0
	}

	lines := strings.Split(normalized, "\n")
	closeIdx := -1
	for i := 1; i < len(lines); i++ {
		trimmed := strings.TrimSpace(lines[i])
		if trimmed == "---" || trimmed == "..." {
			closeIdx = i
			break
		}
	}
	if closeIdx == -1 {
		return nil, content, false, eol, 0
	}

	fmLines = lines[1:closeIdx]
	bodyLines := lines[closeIdx+1:]
	bodyStr := strings.Join(bodyLines, eol)
	return fmLines, bodyStr, true, eol, closeIdx + 1
}

// unquoteYAML trims whitespace and strips matching single or double quotes from a YAML scalar.
func unquoteYAML(raw string) string {
	s := strings.TrimSpace(raw)
	if len(s) >= 2 {
		if s[0] == '"' && s[len(s)-1] == '"' {
			inner := s[1 : len(s)-1]
			inner = strings.ReplaceAll(inner, `\"`, `"`)
			inner = strings.ReplaceAll(inner, `\\`, `\`)
			return inner
		}
		if s[0] == '\'' && s[len(s)-1] == '\'' {
			inner := s[1 : len(s)-1]
			inner = strings.ReplaceAll(inner, `''`, `'`)
			return inner
		}
	}
	return s
}

// parseInlineYAMLList parses a bracketed YAML array like `["Alice", 'A.S.', eng]`.
func parseInlineYAMLList(raw string) []string {
	s := strings.TrimSpace(raw)
	if len(s) < 2 || s[0] != '[' || s[len(s)-1] != ']' {
		return nil
	}
	inner := strings.TrimSpace(s[1 : len(s)-1])
	if inner == "" {
		return []string{}
	}

	var items []string
	var cur strings.Builder
	var quote byte
	escaped := false

	for i := 0; i < len(inner); i++ {
		c := inner[i]
		if escaped {
			cur.WriteByte(c)
			escaped = false
			continue
		}
		if quote != 0 {
			if quote == '"' && c == '\\' {
				escaped = true
				cur.WriteByte(c)
				continue
			}
			if c == quote {
				quote = 0
			}
			cur.WriteByte(c)
			continue
		}
		if c == '"' || c == '\'' {
			quote = c
			cur.WriteByte(c)
			continue
		}
		if c == ',' {
			val := unquoteYAML(cur.String())
			if val != "" {
				items = append(items, val)
			}
			cur.Reset()
			continue
		}
		cur.WriteByte(c)
	}

	if last := unquoteYAML(cur.String()); last != "" {
		items = append(items, last)
	}
	return items
}

// parsePersonMetadata extracts person fields from YAML frontmatter and falls back to
// the first H1 heading or filename stem when `name` is absent.
func parsePersonMetadata(content, relPath string) parsedMetadata {
	meta := parsedMetadata{
		Aliases: []string{},
		Tags:    []string{},
	}

	fmLines, body, hasFM, _, _ := splitFrontmatter(content)
	if hasFM {
		var currentListKey string
		for _, line := range fmLines {
			trimmed := strings.TrimSpace(line)
			if trimmed == "" || strings.HasPrefix(trimmed, "#") {
				continue
			}

			// Continuation item of a YAML block list (`  - value`)
			if currentListKey != "" && (strings.HasPrefix(trimmed, "- ") || trimmed == "-") {
				val := unquoteYAML(strings.TrimPrefix(trimmed, "-"))
				if val != "" {
					switch currentListKey {
					case "aliases":
						meta.Aliases = appendUniqueString(meta.Aliases, val)
					case "tags":
						meta.Tags = appendUniqueString(meta.Tags, val)
					}
				}
				continue
			}

			// Check for top-level `key: value`
			if strings.HasPrefix(line, " ") || strings.HasPrefix(line, "\t") {
				continue
			}

			colonIdx := strings.IndexByte(line, ':')
			if colonIdx <= 0 {
				currentListKey = ""
				continue
			}

			key := strings.ToLower(strings.TrimSpace(line[:colonIdx]))
			rawVal := strings.TrimSpace(line[colonIdx+1:])
			currentListKey = ""

			switch key {
			case "name", "fullname", "full_name":
				if meta.Name == "" {
					meta.Name = unquoteYAML(rawVal)
				}
			case "role", "title", "position":
				if meta.Role == "" {
					meta.Role = unquoteYAML(rawVal)
				}
			case "org", "organization", "company", "team":
				if meta.Org == "" {
					meta.Org = unquoteYAML(rawVal)
				}
			case "email", "mail":
				if meta.Email == "" {
					meta.Email = unquoteYAML(rawVal)
				}
			case "aliases", "alias":
				if rawVal == "" {
					currentListKey = "aliases"
				} else if strings.HasPrefix(rawVal, "[") {
					for _, v := range parseInlineYAMLList(rawVal) {
						meta.Aliases = appendUniqueString(meta.Aliases, v)
					}
				} else {
					for _, part := range strings.Split(rawVal, ",") {
						if v := unquoteYAML(part); v != "" {
							meta.Aliases = appendUniqueString(meta.Aliases, v)
						}
					}
				}
			case "tags", "tag":
				if rawVal == "" {
					currentListKey = "tags"
				} else if strings.HasPrefix(rawVal, "[") {
					for _, v := range parseInlineYAMLList(rawVal) {
						meta.Tags = appendUniqueString(meta.Tags, v)
					}
				} else {
					for _, part := range strings.Split(rawVal, ",") {
						if v := unquoteYAML(part); v != "" {
							meta.Tags = appendUniqueString(meta.Tags, v)
						}
					}
				}
			}
		}
	}

	if meta.Name == "" {
		meta.Name = extractFirstH1(body)
	}
	if meta.Name == "" {
		meta.Name = filenameStem(relPath)
	}

	return meta
}

func extractFirstH1(body string) string {
	normalized := strings.ReplaceAll(body, "\r\n", "\n")
	for _, line := range strings.Split(normalized, "\n") {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "# ") {
			h := strings.TrimSpace(strings.TrimPrefix(trimmed, "# "))
			h = strings.TrimRight(h, " #")
			if h != "" {
				return h
			}
		}
	}
	return ""
}

func filenameStem(relPath string) string {
	base := path.Base(strings.ReplaceAll(relPath, "\\", "/"))
	lower := strings.ToLower(base)
	if strings.HasSuffix(lower, ".markdown") {
		return base[:len(base)-len(".markdown")]
	}
	if strings.HasSuffix(lower, ".md") {
		return base[:len(base)-len(".md")]
	}
	return base
}

func appendUniqueString(list []string, item string) []string {
	clean := strings.TrimSpace(item)
	if clean == "" {
		return list
	}
	for _, existing := range list {
		if strings.EqualFold(existing, clean) {
			return list
		}
	}
	return append(list, clean)
}

func cleanStringList(items []string) []string {
	out := make([]string, 0, len(items))
	for _, item := range items {
		out = appendUniqueString(out, item)
	}
	return out
}

func escapeYAMLQuoted(value string) string {
	v := strings.ReplaceAll(value, `\`, `\\`)
	v = strings.ReplaceAll(v, `"`, `\"`)
	v = strings.ReplaceAll(v, "\r", " ")
	v = strings.ReplaceAll(v, "\n", " ")
	return `"` + v + `"`
}

func formatYAMLInlineList(items []string) string {
	clean := cleanStringList(items)
	if len(clean) == 0 {
		return "[]"
	}
	quoted := make([]string, len(clean))
	for i, item := range clean {
		quoted[i] = escapeYAMLQuoted(item)
	}
	return "[" + strings.Join(quoted, ", ") + "]"
}

// buildPersonTemplate generates a clean starter Markdown file for a newly created person.
func buildPersonTemplate(input PersonInput) string {
	name := strings.TrimSpace(input.Name)
	role := strings.TrimSpace(input.Role)
	org := strings.TrimSpace(input.Org)
	email := strings.TrimSpace(input.Email)
	aliases := cleanStringList(input.Aliases)
	tags := cleanStringList(input.Tags)

	var b strings.Builder
	b.WriteString("---\n")
	b.WriteString("type: person\n")
	b.WriteString(fmt.Sprintf("name: %s\n", escapeYAMLQuoted(name)))
	if role != "" {
		b.WriteString(fmt.Sprintf("role: %s\n", escapeYAMLQuoted(role)))
	}
	if org != "" {
		b.WriteString(fmt.Sprintf("org: %s\n", escapeYAMLQuoted(org)))
	}
	if email != "" {
		b.WriteString(fmt.Sprintf("email: %s\n", escapeYAMLQuoted(email)))
	}
	if len(aliases) > 0 {
		b.WriteString(fmt.Sprintf("aliases: %s\n", formatYAMLInlineList(aliases)))
	}
	if len(tags) > 0 {
		b.WriteString(fmt.Sprintf("tags: %s\n", formatYAMLInlineList(tags)))
	}
	b.WriteString("---\n\n")
	b.WriteString(fmt.Sprintf("# %s\n\n", name))
	b.WriteString("## Notes\n\n- \n")
	return b.String()
}

// updatePersonFrontmatter updates managed person fields inside YAML frontmatter
// while preserving unknown user keys, comments, line endings, and the entire Markdown body.
func updatePersonFrontmatter(content string, input PersonInput) string {
	fmLines, body, hasFM, eol, _ := splitFrontmatter(content)

	name := strings.TrimSpace(input.Name)
	role := strings.TrimSpace(input.Role)
	org := strings.TrimSpace(input.Org)
	email := strings.TrimSpace(input.Email)
	aliases := cleanStringList(input.Aliases)
	tags := cleanStringList(input.Tags)

	if !hasFM {
		// Prepend new frontmatter while preserving the full existing note content verbatim.
		var fm []string
		fm = append(fm, "---", "type: person", fmt.Sprintf("name: %s", escapeYAMLQuoted(name)))
		if role != "" {
			fm = append(fm, fmt.Sprintf("role: %s", escapeYAMLQuoted(role)))
		}
		if org != "" {
			fm = append(fm, fmt.Sprintf("org: %s", escapeYAMLQuoted(org)))
		}
		if email != "" {
			fm = append(fm, fmt.Sprintf("email: %s", escapeYAMLQuoted(email)))
		}
		if len(aliases) > 0 {
			fm = append(fm, fmt.Sprintf("aliases: %s", formatYAMLInlineList(aliases)))
		}
		if len(tags) > 0 {
			fm = append(fm, fmt.Sprintf("tags: %s", formatYAMLInlineList(tags)))
		}
		fm = append(fm, "---")
		prefix := strings.Join(fm, eol)
		if strings.TrimSpace(content) == "" {
			return prefix + eol + eol
		}
		if strings.HasPrefix(content, eol) {
			return prefix + eol + content
		}
		return prefix + eol + eol + content
	}

	// Preserve unknown keys while updating known person fields in place.
	updated := make([]string, 0, len(fmLines)+6)
	seen := map[string]bool{}
	skippingList := false

	for _, line := range fmLines {
		trimmed := strings.TrimSpace(line)
		if skippingList {
			if trimmed == "" || strings.HasPrefix(line, " ") || strings.HasPrefix(line, "\t") || strings.HasPrefix(trimmed, "-") {
				continue
			}
			skippingList = false
		}

		if trimmed == "" || strings.HasPrefix(trimmed, "#") || strings.HasPrefix(line, " ") || strings.HasPrefix(line, "\t") {
			updated = append(updated, line)
			continue
		}

		colonIdx := strings.IndexByte(line, ':')
		if colonIdx <= 0 {
			updated = append(updated, line)
			continue
		}

		key := strings.ToLower(strings.TrimSpace(line[:colonIdx]))
		rawVal := strings.TrimSpace(line[colonIdx+1:])

		switch key {
		case "type":
			seen["type"] = true
			updated = append(updated, line)
		case "name", "fullname", "full_name":
			if !seen["name"] {
				seen["name"] = true
				updated = append(updated, fmt.Sprintf("name: %s", escapeYAMLQuoted(name)))
			}
		case "role", "title", "position":
			if !seen["role"] {
				seen["role"] = true
				if role != "" {
					updated = append(updated, fmt.Sprintf("role: %s", escapeYAMLQuoted(role)))
				}
			}
		case "org", "organization", "company", "team":
			if !seen["org"] {
				seen["org"] = true
				if org != "" {
					updated = append(updated, fmt.Sprintf("org: %s", escapeYAMLQuoted(org)))
				}
			}
		case "email", "mail":
			if !seen["email"] {
				seen["email"] = true
				if email != "" {
					updated = append(updated, fmt.Sprintf("email: %s", escapeYAMLQuoted(email)))
				}
			}
		case "aliases", "alias":
			if rawVal == "" {
				skippingList = true
			}
			if !seen["aliases"] {
				seen["aliases"] = true
				if len(aliases) > 0 {
					updated = append(updated, fmt.Sprintf("aliases: %s", formatYAMLInlineList(aliases)))
				}
			}
		case "tags", "tag":
			if rawVal == "" {
				skippingList = true
			}
			if !seen["tags"] {
				seen["tags"] = true
				if len(tags) > 0 {
					updated = append(updated, fmt.Sprintf("tags: %s", formatYAMLInlineList(tags)))
				}
			}
		default:
			updated = append(updated, line)
		}
	}

	if !seen["type"] {
		updated = append([]string{"type: person"}, updated...)
	}
	if !seen["name"] && name != "" {
		updated = append(updated, fmt.Sprintf("name: %s", escapeYAMLQuoted(name)))
	}
	if !seen["role"] && role != "" {
		updated = append(updated, fmt.Sprintf("role: %s", escapeYAMLQuoted(role)))
	}
	if !seen["org"] && org != "" {
		updated = append(updated, fmt.Sprintf("org: %s", escapeYAMLQuoted(org)))
	}
	if !seen["email"] && email != "" {
		updated = append(updated, fmt.Sprintf("email: %s", escapeYAMLQuoted(email)))
	}
	if !seen["aliases"] && len(aliases) > 0 {
		updated = append(updated, fmt.Sprintf("aliases: %s", formatYAMLInlineList(aliases)))
	}
	if !seen["tags"] && len(tags) > 0 {
		updated = append(updated, fmt.Sprintf("tags: %s", formatYAMLInlineList(tags)))
	}

	var out strings.Builder
	out.WriteString("---")
	out.WriteString(eol)
	for _, line := range updated {
		out.WriteString(line)
		out.WriteString(eol)
	}
	out.WriteString("---")
	if body != "" {
		out.WriteString(eol)
		out.WriteString(body)
	} else {
		out.WriteString(eol)
	}
	return out.String()
}
