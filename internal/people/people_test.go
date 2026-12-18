package people

import (
	"strings"
	"testing"

	"github.com/sasch/agy-md-editor/internal/workspace"
)

func setupTestWorkspace(t *testing.T) *workspace.Workspace {
	t.Helper()
	ws, err := workspace.New(t.TempDir())
	if err != nil {
		t.Fatalf("failed to create temp workspace: %v", err)
	}
	return ws
}

func TestBuildIndex_DiscoveryMentionsTasksAndGraph(t *testing.T) {
	ws := setupTestWorkspace(t)

	// 1. Person with full YAML frontmatter (inline arrays)
	if err := ws.WriteFile("People/Alice Smith.md", `---
type: person
name: "Alice Smith"
role: "Engineering Lead"
org: "Acme Corp"
email: "alice@acme.com"
aliases: ["Alice", "AS"]
tags: ["engineering", "backend"]
---

# Alice Smith

Works closely with [@Carol Vance](Carol%20Vance.md).
Self link should be ignored: [@Alice Smith](Alice%20Smith.md).
`); err != nil {
		t.Fatal(err)
	}

	// 2. Person with block YAML lists
	if err := ws.WriteFile("People/Bob Lee.md", `---
name: Bob Lee
title: Product Manager
team: Core
aliases:
  - Bobby
tags:
  - product
  - roadmap
---

# Bob Lee
`); err != nil {
		t.Fatal(err)
	}

	// 3. Person with no frontmatter (H1 fallback)
	if err := ws.WriteFile("People/Carol Vance.md", "# Carol Vance\n\nDesigner.\n"); err != nil {
		t.Fatal(err)
	}

	// 4. Meeting note in subfolder mentioning Alice and Bob with tasks + code blocks
	if err := ws.WriteFile("Meetings/2026-12-18 Sync.md", `---
title: Weekly Sync
---

# Weekly Sync

## Discussion

Talked with [@Alice Smith](../People/Alice%20Smith.md) and [@Bob Lee](../People/Bob%20Lee.md).

`+"```"+`markdown
- [ ] Ignored inside code block [@Alice Smith](../People/Alice%20Smith.md)
`+"```"+`

Inline code ignored: `+"`[@Bob Lee](../People/Bob%20Lee.md)`"+`

## Action Items

- [ ] [@Alice Smith](../People/Alice%20Smith.md) finalize API schema
- [x] [@Bob Lee](../People/Bob%20Lee.md) share Q1 roadmap
  - [ ] Follow up with [@Alice Smith](<../People/Alice Smith.md#notes>) on deploy
`); err != nil {
		t.Fatal(err)
	}

	idx, details, err := BuildIndex(ws, "People")
	if err != nil {
		t.Fatalf("BuildIndex failed: %v", err)
	}

	if idx.Folder != "People" {
		t.Fatalf("expected folder People, got %q", idx.Folder)
	}
	if len(idx.People) != 3 {
		t.Fatalf("expected 3 people, got %d", len(idx.People))
	}

	// Verify Alice details
	aliceDet := details["People/Alice Smith.md"]
	if aliceDet == nil {
		t.Fatalf("missing Alice detail")
	}
	if aliceDet.Person.Name != "Alice Smith" || aliceDet.Person.Role != "Engineering Lead" || aliceDet.Person.Org != "Acme Corp" {
		t.Fatalf("unexpected Alice metadata: %+v", aliceDet.Person)
	}
	if aliceDet.Person.MentionCount != 3 {
		t.Fatalf("expected Alice MentionCount=3, got %d (%+v)", aliceDet.Person.MentionCount, aliceDet.Mentions)
	}
	if aliceDet.Person.OpenTaskCount != 2 || aliceDet.Person.DoneTaskCount != 0 {
		t.Fatalf("expected Alice tasks open=2 done=0, got open=%d done=%d", aliceDet.Person.OpenTaskCount, aliceDet.Person.DoneTaskCount)
	}
	if len(aliceDet.Tasks) != 2 {
		t.Fatalf("expected 2 tasks for Alice, got %d", len(aliceDet.Tasks))
	}
	if aliceDet.Tasks[0].Section != "Action Items" {
		t.Fatalf("expected section 'Action Items', got %q", aliceDet.Tasks[0].Section)
	}

	// Verify Bob details (block YAML list + task done)
	bobDet := details["People/Bob Lee.md"]
	if bobDet == nil {
		t.Fatalf("missing Bob detail")
	}
	if bobDet.Person.Role != "Product Manager" || bobDet.Person.Org != "Core" {
		t.Fatalf("unexpected Bob metadata: %+v", bobDet.Person)
	}
	if len(bobDet.Person.Aliases) != 1 || bobDet.Person.Aliases[0] != "Bobby" {
		t.Fatalf("expected Bob alias Bobby, got %+v", bobDet.Person.Aliases)
	}
	if bobDet.Person.OpenTaskCount != 0 || bobDet.Person.DoneTaskCount != 1 {
		t.Fatalf("expected Bob tasks open=0 done=1, got open=%d done=%d", bobDet.Person.OpenTaskCount, bobDet.Person.DoneTaskCount)
	}

	// Verify Carol H1 fallback + profile-to-profile mention from Alice
	carolDet := details["People/Carol Vance.md"]
	if carolDet == nil {
		t.Fatalf("missing Carol detail")
	}
	if carolDet.Person.Name != "Carol Vance" || carolDet.Person.MentionCount != 1 {
		t.Fatalf("unexpected Carol detail: %+v", carolDet.Person)
	}

	// Verify graph edges: (Alice <-> Bob via Meetings/2026-12-18 Sync.md) and (Alice <-> Carol via People/Alice Smith.md)
	if len(idx.Edges) != 2 {
		t.Fatalf("expected 2 graph edges, got %d: %+v", len(idx.Edges), idx.Edges)
	}
	if len(aliceDet.CoMentions) != 2 {
		t.Fatalf("expected 2 co-mentions for Alice, got %d", len(aliceDet.CoMentions))
	}
}

func TestCreateAndUpdatePersonMetadata(t *testing.T) {
	ws := setupTestWorkspace(t)

	created, err := CreatePerson(ws, "People", PersonInput{
		Name:    "Dana / Ops",
		Role:    "SRE",
		Org:     "Infra",
		Email:   "dana@example.com",
		Aliases: []string{"Dana", "dana"},
		Tags:    []string{"ops", "oncall"},
	})
	if err != nil {
		t.Fatalf("CreatePerson failed: %v", err)
	}
	if created.Path != "People/Dana Ops.md" {
		t.Fatalf("expected sanitized path People/Dana Ops.md, got %q", created.Path)
	}
	if len(created.Aliases) != 1 {
		t.Fatalf("expected deduplicated aliases, got %+v", created.Aliases)
	}

	// Duplicate creation should fail safely
	if _, err := CreatePerson(ws, "People", PersonInput{Name: "Dana / Ops"}); err == nil {
		t.Fatalf("expected error on duplicate person creation")
	}

	// Inject an unknown frontmatter field and custom body, then update metadata
	raw, err := ws.ReadFile(created.Path)
	if err != nil {
		t.Fatal(err)
	}
	custom := strings.Replace(raw, "type: person\n", "type: person\ncustom_id: \"EMP-42\"\n", 1) + "\nKeep this paragraph.\n"
	if err := ws.WriteFile(created.Path, custom); err != nil {
		t.Fatal(err)
	}

	updated, err := UpdatePersonMetadata(ws, created.Path, PersonInput{
		Name:    "Dana Rivera",
		Role:    "Principal SRE",
		Org:     "Platform",
		Email:   "dana.r@example.com",
		Aliases: []string{"DR"},
		Tags:    []string{"platform"},
	})
	if err != nil {
		t.Fatalf("UpdatePersonMetadata failed: %v", err)
	}
	if updated.Name != "Dana Rivera" || updated.Role != "Principal SRE" || updated.Org != "Platform" {
		t.Fatalf("unexpected updated person: %+v", updated)
	}

	after, err := ws.ReadFile(created.Path)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(after, `custom_id: "EMP-42"`) {
		t.Fatalf("expected custom frontmatter key to be preserved, got:\n%s", after)
	}
	if !strings.Contains(after, "Keep this paragraph.") {
		t.Fatalf("expected note body to be preserved, got:\n%s", after)
	}
}

func TestToggleTaskLine_PreservesCRLF(t *testing.T) {
	ws := setupTestWorkspace(t)
	initial := "# Tasks\r\n\r\n- [ ] Ask [@Alice](People/Alice.md)\r\n- [x] Done item\r\n"
	if err := ws.WriteFile("Tasks.md", initial); err != nil {
		t.Fatal(err)
	}

	done, err := ToggleTaskLine(ws, "Tasks.md", 3)
	if err != nil {
		t.Fatalf("ToggleTaskLine failed: %v", err)
	}
	if !done {
		t.Fatalf("expected task to become done")
	}

	got, err := ws.ReadFile("Tasks.md")
	if err != nil {
		t.Fatal(err)
	}
	expected := "# Tasks\r\n\r\n- [x] Ask [@Alice](People/Alice.md)\r\n- [x] Done item\r\n"
	if got != expected {
		t.Fatalf("expected %q, got %q", expected, got)
	}

	// Toggle back to unchecked
	done2, err := ToggleTaskLine(ws, "Tasks.md", 3)
	if err != nil {
		t.Fatalf("second ToggleTaskLine failed: %v", err)
	}
	if done2 {
		t.Fatalf("expected task to become open")
	}

	// Non-task line should error cleanly
	if _, err := ToggleTaskLine(ws, "Tasks.md", 1); err == nil {
		t.Fatalf("expected error toggling non-task line")
	}
}
