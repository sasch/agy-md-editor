package tasks

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/sasch/agy-md-editor/internal/workspace"
)

func setupTestWorkspace(t *testing.T, files map[string]string) *workspace.Workspace {
	t.Helper()
	dir := t.TempDir()
	for rel, content := range files {
		abs := filepath.Join(dir, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(abs), 0755); err != nil {
			t.Fatalf("mkdir %s: %v", rel, err)
		}
		if err := os.WriteFile(abs, []byte(content), 0644); err != nil {
			t.Fatalf("write %s: %v", rel, err)
		}
	}
	ws, err := workspace.New(dir)
	if err != nil {
		t.Fatalf("NewWorkspace: %v", err)
	}
	return ws
}

func TestBuildIndexParsesMetadataSubtasksPeopleAndExclusions(t *testing.T) {
	ws := setupTestWorkspace(t, map[string]string{
		"People/Alice Smith.md": "---\nname: Alice Smith\nrole: PM\n---\n# Alice\n",
		"Projects/Launch.md": `---
title: Launch
tags: [ignored-frontmatter]
---
# Release Checklist

- [ ] Finalize spec with [@Alice Smith](../People/Alice%20Smith.md) 📅 2026-12-10 ⏫ #launch #product/v2
  - [ ] Confirm API contract due:2026-12-18 p2 #backend
    - [x] Draft OpenAPI schema !low
  - [ ] Review UI states @due(2026-12-25) 🔺
- [x] Ship staging build [due:: 2026-12-01] [priority:: high] #ops

` + "```markdown\n- [ ] Not a real task inside code fence #fake 📅 2026-12-01\n```" + `

## Follow-ups
- [ ] Check URL https://example.com/docs#anchor and inline ` + "`due:2020-01-01 #code-tag p1`" + ` and issue #123
`,
		"Templates/Meeting.md":   "- [ ] Template placeholder task\n",
		"Archive/Old/Notes.md":   "- [ ] Archived task\n",
		"Drawing.excalidraw.md":  "- [ ] Excalidraw task should be ignored\n",
	})

	now := time.Date(2026, 12, 18, 12, 0, 0, 0, time.UTC)
	idx, err := buildIndexAt(ws, "People", []string{"Templates", "/Archive/Old/"}, now)
	if err != nil {
		t.Fatalf("buildIndexAt failed: %v", err)
	}

	if idx.TotalCount != 6 {
		t.Fatalf("expected 6 tasks (templates, archive, excalidraw, code fence ignored), got %d: %+v", idx.TotalCount, idx.Tasks)
	}
	if idx.OpenCount != 4 || idx.DoneCount != 2 {
		t.Fatalf("expected 4 open and 2 done, got open=%d done=%d", idx.OpenCount, idx.DoneCount)
	}
	if idx.OverdueCount != 1 {
		t.Fatalf("expected 1 overdue open task (2026-12-10; completed 2026-12-01 is not overdue), got %d", idx.OverdueCount)
	}
	if idx.DueTodayCount != 1 {
		t.Fatalf("expected 1 due-today open task (2026-12-18), got %d", idx.DueTodayCount)
	}

	// Verify Task 1: parent task with emoji due date, emoji priority, @person, #tags
	t0 := idx.Tasks[0]
	if t0.Section != "Release Checklist" {
		t.Errorf("expected section 'Release Checklist', got %q", t0.Section)
	}
	if t0.DueDate != "2026-12-10" || t0.Priority != PriorityHigh {
		t.Errorf("expected due=2026-12-10 priority=high, got due=%q priority=%q", t0.DueDate, t0.Priority)
	}
	if len(t0.People) != 1 || t0.People[0].Name != "Alice Smith" || t0.People[0].Path != "People/Alice Smith.md" {
		t.Errorf("expected Alice Smith person ref, got %+v", t0.People)
	}
	if len(t0.Tags) != 2 || t0.Tags[0] != "launch" || t0.Tags[1] != "product/v2" {
		t.Errorf("expected tags [launch product/v2], got %+v", t0.Tags)
	}
	if t0.IndentLevel != 0 || t0.ParentLine != 0 {
		t.Errorf("expected top-level task, got indent=%d parentLine=%d", t0.IndentLevel, t0.ParentLine)
	}

	// Verify Task 2: sub-task with plain text due: and p2
	t1 := idx.Tasks[1]
	if t1.IndentLevel != 1 || t1.ParentLine != t0.LineNumber {
		t.Errorf("expected sub-task of line %d at indent 1, got indent=%d parentLine=%d", t0.LineNumber, t1.IndentLevel, t1.ParentLine)
	}
	if t1.DueDate != "2026-12-18" || t1.Priority != PriorityMedium {
		t.Errorf("expected due=2026-12-18 priority=medium, got due=%q priority=%q", t1.DueDate, t1.Priority)
	}

	// Verify Task 3: deep sub-task (!low, done)
	t2 := idx.Tasks[2]
	if !t2.Done || t2.IndentLevel != 2 || t2.ParentLine != t1.LineNumber || t2.Priority != PriorityLow {
		t.Errorf("unexpected deep sub-task: %+v", t2)
	}

	// Verify Task 4: sibling sub-task (@due(...) + highest emoji)
	t3 := idx.Tasks[3]
	if t3.IndentLevel != 1 || t3.ParentLine != t0.LineNumber || t3.DueDate != "2026-12-25" || t3.Priority != PriorityHighest {
		t.Errorf("unexpected sibling sub-task: %+v", t3)
	}

	// Verify Task 5: dataview due & priority
	t4 := idx.Tasks[4]
	if !t4.Done || t4.DueDate != "2026-12-01" || t4.Priority != PriorityHigh || t4.IndentLevel != 0 {
		t.Errorf("unexpected dataview task: %+v", t4)
	}

	// Verify Task 6: protected spans (URL anchor, inline code, pure numeric #123) ignored
	t5 := idx.Tasks[5]
	if t5.Section != "Follow-ups" {
		t.Errorf("expected section 'Follow-ups', got %q", t5.Section)
	}
	if t5.DueDate != "" || t5.Priority != PriorityNone || len(t5.Tags) != 0 {
		t.Errorf("expected no metadata parsed from URL/code/issue#, got due=%q prio=%q tags=%+v", t5.DueDate, t5.Priority, t5.Tags)
	}
	if t5.Text != "Check URL https://example.com/docs#anchor and inline `due:2020-01-01 #code-tag p1` and issue #123" {
		t.Errorf("expected inline code preserved in display text, got %q", t5.Text)
	}
}

func TestNormalizeExcludedFolders(t *testing.T) {
	got := NormalizeExcludedFolders([]string{" /Templates/ ", "Archive\\2025", "templates", "..", "", "./Drafts/"})
	if len(got) != 3 || got[0] != "Templates" || got[1] != "Archive/2025" || got[2] != "Drafts" {
		t.Fatalf("unexpected normalized excluded folders: %+v", got)
	}
}
