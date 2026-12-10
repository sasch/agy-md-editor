package search

import (
	"bufio"
	"os"
	"path/filepath"
	"strings"

	"github.com/sasch/agy-md-editor/internal/workspace"
)

type SearchMatch struct {
	LineNumber  int    `json:"lineNumber"`
	LineContent string `json:"lineContent"`
}

type SearchResult struct {
	Path    string        `json:"path"`
	Matches []SearchMatch `json:"matches"`
}

// SearchContent scans all text files in workspace for query string
func SearchContent(ws *workspace.Workspace, query string) ([]SearchResult, error) {
	results := make([]SearchResult, 0)
	trimmedQuery := strings.TrimSpace(query)
	if ws == nil || trimmedQuery == "" {
		return results, nil
	}
	queryLower := strings.ToLower(trimmedQuery)

	err := filepath.WalkDir(ws.Root, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		name := d.Name()
		if path != ws.Root {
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

		// Only search markdown, diagram source, and text files
		ext := strings.ToLower(filepath.Ext(name))
		if ext != ".md" && ext != ".markdown" && ext != ".txt" && ext != ".json" && ext != ".yaml" && ext != ".yml" && ext != ".mmd" && ext != ".mermaid" {
			return nil
		}

		rel, err := filepath.Rel(ws.Root, path)
		if err != nil {
			return nil
		}

		file, err := os.Open(path)
		if err != nil {
			return nil
		}
		defer file.Close()

		scanner := bufio.NewScanner(file)
		scanner.Buffer(make([]byte, 0, 64*1024), 2*1024*1024)
		lineNum := 0
		var matches []SearchMatch

		for scanner.Scan() {
			lineNum++
			lineText := scanner.Text()
			if strings.Contains(strings.ToLower(lineText), queryLower) {
				matches = append(matches, SearchMatch{
					LineNumber:  lineNum,
					LineContent: lineText,
				})
				if len(matches) >= 20 { // Cap matches per file
					break
				}
			}
		}

		if len(matches) > 0 {
			results = append(results, SearchResult{
				Path:    filepath.ToSlash(rel),
				Matches: matches,
			})
		}

		if len(results) >= 50 { // Cap total files
			return filepath.SkipAll
		}

		return nil
	})

	return results, err
}
