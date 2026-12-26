package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLoadBookmarksMissingDoesNotCreateDir(t *testing.T) {
	wsDir := t.TempDir()
	ws, err := New(wsDir)
	if err != nil {
		t.Fatal(err)
	}

	data, err := ws.LoadBookmarks()
	if err != nil {
		t.Fatalf("LoadBookmarks missing: %v", err)
	}
	if data.Version != BookmarksSchemaVersion || len(data.Pinned) != 0 || len(data.Groups) != 0 {
		t.Fatalf("unexpected empty bookmarks: %+v", data)
	}
	if _, err := os.Stat(filepath.Join(wsDir, ".agy")); !os.IsNotExist(err) {
		t.Fatalf("expected .agy directory not to be created on missing read, stat err=%v", err)
	}
}

func TestBookmarksRoundTripAndMultiGroup(t *testing.T) {
	wsDir := t.TempDir()
	ws, err := New(wsDir)
	if err != nil {
		t.Fatal(err)
	}

	in := &BookmarksData{
		Pinned: []PinnedNote{
			{Path: "notes/daily.md", Label: "Today", PinnedAt: "2026-12-26T08:00:00Z"},
		},
		Groups: []BookmarkGroup{
			{
				ID:    "grp-work",
				Name:  "Work",
				Color: "#3b82f6",
				Items: []BookmarkItem{
					{Path: "notes/daily.md", IsDir: false, Label: "Daily Log"},
					{Path: "projects", IsDir: true},
				},
			},
			{
				ID:    "grp-focus",
				Name:  "Focus",
				Color: "#10b981",
				Items: []BookmarkItem{
					{Path: "notes/daily.md", IsDir: false},
				},
			},
		},
	}

	if err := ws.SaveBookmarks(in); err != nil {
		t.Fatalf("SaveBookmarks: %v", err)
	}

	got, err := ws.LoadBookmarks()
	if err != nil {
		t.Fatalf("LoadBookmarks: %v", err)
	}
	if got.Version != BookmarksSchemaVersion {
		t.Fatalf("version = %d, want %d", got.Version, BookmarksSchemaVersion)
	}
	if len(got.Pinned) != 1 || got.Pinned[0].Path != "notes/daily.md" || got.Pinned[0].Label != "Today" {
		t.Fatalf("unexpected pinned: %+v", got.Pinned)
	}
	if len(got.Groups) != 2 {
		t.Fatalf("groups len = %d, want 2", len(got.Groups))
	}
	if len(got.Groups[0].Items) != 2 || !got.Groups[0].Items[1].IsDir || got.Groups[0].Items[1].Path != "projects" {
		t.Fatalf("unexpected group 0 items: %+v", got.Groups[0].Items)
	}
	if len(got.Groups[1].Items) != 1 || got.Groups[1].Items[0].Path != "notes/daily.md" {
		t.Fatalf("expected shared note in group 1, got: %+v", got.Groups[1].Items)
	}
}

func TestNormalizeBookmarksSanitizesAndDeduplicates(t *testing.T) {
	in := &BookmarksData{
		Pinned: []PinnedNote{
			{Path: `./notes\alpha.md`, Label: "  Alpha  "},
			{Path: "notes/alpha.md", Label: "Duplicate"},
			{Path: "../escape.md"},
			{Path: "/abs/secret.md"},
			{Path: `C:\Windows\system32\cmd.exe`},
			{Path: ""},
		},
		Groups: []BookmarkGroup{
			{ID: "", Name: "   ", Items: []BookmarkItem{{Path: "a.md"}}},
			{
				ID:   "",
				Name: "  Team  ",
				Items: []BookmarkItem{
					{Path: `folder\sub\doc.md`, Label: " Doc "},
					{Path: "folder/sub/doc.md", Label: "Dup"},
					{Path: "../bad.md"},
					{Path: "folder/sub", IsDir: true},
				},
			},
			{
				ID:    "grp-2",
				Name:  "Second",
				Items: []BookmarkItem{},
			},
		},
	}

	got := NormalizeBookmarksData(in)
	if len(got.Pinned) != 1 || got.Pinned[0].Path != "notes/alpha.md" || got.Pinned[0].Label != "Alpha" {
		t.Fatalf("unexpected normalized pinned: %+v", got.Pinned)
	}
	if len(got.Groups) != 2 {
		t.Fatalf("groups len = %d, want 2", len(got.Groups))
	}
	if got.Groups[0].Name != "Team" || got.Groups[0].ID == "" {
		t.Fatalf("unexpected group 0 header: %+v", got.Groups[0])
	}
	if got.Groups[0].ID == got.Groups[1].ID {
		t.Fatalf("expected unique group IDs, both were %q", got.Groups[0].ID)
	}
	if len(got.Groups[0].Items) != 2 || got.Groups[0].Items[0].Path != "folder/sub/doc.md" || got.Groups[0].Items[0].Label != "Doc" {
		t.Fatalf("unexpected group 0 items: %+v", got.Groups[0].Items)
	}
	if got.Groups[1].Items == nil {
		t.Fatalf("expected non-nil Items slice on empty group")
	}
}

func TestLoadBookmarksMalformedJSONReturnsError(t *testing.T) {
	wsDir := t.TempDir()
	ws, err := New(wsDir)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(ws.BookmarksFilePath()), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(ws.BookmarksFilePath(), []byte("{not valid json"), 0644); err != nil {
		t.Fatal(err)
	}

	if _, err := ws.LoadBookmarks(); err == nil {
		t.Fatalf("expected error for malformed bookmarks.json")
	}
}
