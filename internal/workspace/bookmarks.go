package workspace

import (
	"encoding/json"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"strings"
)

const BookmarksSchemaVersion = 1

// PinnedNote stores a note pinned to the top of the Bookmarks sidebar.
type PinnedNote struct {
	Path     string `json:"path"`
	Label    string `json:"label,omitempty"`
	PinnedAt string `json:"pinnedAt,omitempty"`
}

// BookmarkItem stores a bookmarked workspace file or folder inside a group.
type BookmarkItem struct {
	Path  string `json:"path"`
	IsDir bool   `json:"isDir"`
	Label string `json:"label,omitempty"`
}

// BookmarkGroup stores a flat ordered list of bookmarked workspace files and folders.
type BookmarkGroup struct {
	ID    string         `json:"id"`
	Name  string         `json:"name"`
	Color string         `json:"color,omitempty"`
	Items []BookmarkItem `json:"items"`
}

// BookmarksData is persisted at <workspace>/.agy/bookmarks.json.
type BookmarksData struct {
	Version int             `json:"version"`
	Pinned  []PinnedNote    `json:"pinned"`
	Groups  []BookmarkGroup `json:"groups"`
}

func isWindowsDrivePrefix(p string) bool {
	return len(p) >= 2 &&
		((p[0] >= 'a' && p[0] <= 'z') || (p[0] >= 'A' && p[0] <= 'Z')) &&
		p[1] == ':'
}

func normalizeBookmarkRelPath(raw string) (string, bool) {
	s := strings.TrimSpace(raw)
	if s == "" || strings.ContainsAny(s, "\x00\r\n") {
		return "", false
	}
	s = strings.ReplaceAll(s, `\`, "/")
	if strings.HasPrefix(s, "/") || isWindowsDrivePrefix(s) {
		return "", false
	}
	for strings.HasPrefix(s, "./") {
		s = strings.TrimPrefix(s, "./")
	}
	cleaned := path.Clean(s)
	cleaned = strings.TrimSuffix(cleaned, "/")
	if cleaned == "" || cleaned == "." || cleaned == ".." || strings.HasPrefix(cleaned, "../") || strings.HasPrefix(cleaned, "/") {
		return "", false
	}
	return cleaned, true
}

// NormalizeBookmarksData sanitizes paths, trims labels/names, ensures non-nil slices,
// and deduplicates pinned notes and per-group items.
func NormalizeBookmarksData(data *BookmarksData) *BookmarksData {
	out := &BookmarksData{
		Version: BookmarksSchemaVersion,
		Pinned:  []PinnedNote{},
		Groups:  []BookmarkGroup{},
	}
	if data == nil {
		return out
	}

	seenPinned := make(map[string]struct{}, len(data.Pinned))
	for _, entry := range data.Pinned {
		normPath, ok := normalizeBookmarkRelPath(entry.Path)
		if !ok {
			continue
		}
		if _, dup := seenPinned[normPath]; dup {
			continue
		}
		seenPinned[normPath] = struct{}{}
		out.Pinned = append(out.Pinned, PinnedNote{
			Path:     normPath,
			Label:    strings.TrimSpace(entry.Label),
			PinnedAt: strings.TrimSpace(entry.PinnedAt),
		})
	}

	seenGroupIDs := make(map[string]struct{}, len(data.Groups))
	for idx, g := range data.Groups {
		name := strings.TrimSpace(g.Name)
		if name == "" {
			continue
		}
		id := strings.TrimSpace(g.ID)
		if id == "" {
			id = fmt.Sprintf("grp-%d", idx+1)
		}
		baseID := id
		for suffix := 2; ; suffix++ {
			if _, exists := seenGroupIDs[id]; !exists {
				break
			}
			id = fmt.Sprintf("%s-%d", baseID, suffix)
		}
		seenGroupIDs[id] = struct{}{}

		items := []BookmarkItem{}
		seenItems := make(map[string]struct{}, len(g.Items))
		for _, item := range g.Items {
			normPath, ok := normalizeBookmarkRelPath(item.Path)
			if !ok {
				continue
			}
			if _, dup := seenItems[normPath]; dup {
				continue
			}
			seenItems[normPath] = struct{}{}
			items = append(items, BookmarkItem{
				Path:  normPath,
				IsDir: item.IsDir,
				Label: strings.TrimSpace(item.Label),
			})
		}

		out.Groups = append(out.Groups, BookmarkGroup{
			ID:    id,
			Name:  name,
			Color: strings.TrimSpace(g.Color),
			Items: items,
		})
	}

	return out
}

// BookmarksFilePath returns the absolute path to .agy/bookmarks.json inside the workspace.
func (w *Workspace) BookmarksFilePath() string {
	return filepath.Join(w.Root, ".agy", "bookmarks.json")
}

// LoadBookmarks reads .agy/bookmarks.json. A missing file returns empty normalized data
// without creating the .agy directory. Malformed JSON returns an error.
func (w *Workspace) LoadBookmarks() (*BookmarksData, error) {
	filePath := w.BookmarksFilePath()
	raw, err := os.ReadFile(filePath)
	if err != nil {
		if os.IsNotExist(err) {
			return NormalizeBookmarksData(nil), nil
		}
		return nil, fmt.Errorf("failed to read bookmarks file: %w", err)
	}

	var parsed BookmarksData
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return nil, fmt.Errorf("failed to parse bookmarks file: %w", err)
	}
	return NormalizeBookmarksData(&parsed), nil
}

// SaveBookmarks atomically writes normalized bookmarks data to .agy/bookmarks.json.
func (w *Workspace) SaveBookmarks(data *BookmarksData) error {
	norm := NormalizeBookmarksData(data)
	destPath := w.BookmarksFilePath()
	dir := filepath.Dir(destPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return fmt.Errorf("failed to create bookmarks directory: %w", err)
	}

	encoded, err := json.MarshalIndent(norm, "", "  ")
	if err != nil {
		return fmt.Errorf("failed to encode bookmarks: %w", err)
	}
	encoded = append(encoded, '\n')

	tmpFile, err := os.CreateTemp(dir, "bookmarks-*.tmp")
	if err != nil {
		return fmt.Errorf("failed to create temp bookmarks file: %w", err)
	}
	tmpName := tmpFile.Name()
	cleanup := true
	defer func() {
		if cleanup {
			_ = os.Remove(tmpName)
		}
	}()

	if _, err := tmpFile.Write(encoded); err != nil {
		_ = tmpFile.Close()
		return fmt.Errorf("failed to write temp bookmarks file: %w", err)
	}
	if err := tmpFile.Close(); err != nil {
		return fmt.Errorf("failed to close temp bookmarks file: %w", err)
	}
	if err := os.Rename(tmpName, destPath); err != nil {
		return fmt.Errorf("failed to replace bookmarks file: %w", err)
	}
	cleanup = false
	return nil
}
