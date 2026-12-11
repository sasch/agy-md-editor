package workspace

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestResolvePathSecurity(t *testing.T) {
	base := t.TempDir()
	wsDir := filepath.Join(base, "notes")
	siblingDir := filepath.Join(base, "notes-secret")
	if err := os.MkdirAll(wsDir, 0755); err != nil {
		t.Fatalf("mkdir ws: %v", err)
	}
	if err := os.MkdirAll(siblingDir, 0755); err != nil {
		t.Fatalf("mkdir sibling: %v", err)
	}

	ws, err := New(wsDir)
	if err != nil {
		t.Fatalf("New: %v", err)
	}

	// Valid relative path inside workspace
	p, err := ws.ResolvePath("sub/note.md")
	if err != nil {
		t.Fatalf("expected valid path, got err: %v", err)
	}
	if p != filepath.Join(wsDir, "sub", "note.md") {
		t.Fatalf("unexpected resolved path: %s", p)
	}

	// Traversal attempts (including sibling prefix directory) must fail
	badPaths := []string{
		"../secret.md",
		"../notes-secret/secret.md",
		"sub/../../notes-secret/secret.md",
		"..",
	}
	for _, bp := range badPaths {
		if got, err := ws.ResolvePath(bp); err == nil {
			t.Errorf("expected error for %q, but resolved to %q", bp, got)
		}
	}
}

func TestReadWriteFileRoundTrip(t *testing.T) {
	ws, err := New(t.TempDir())
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	content := "# Hello\n\nTest content\n"
	if err := ws.WriteFile("dir/test.md", content); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	got, err := ws.ReadFile("dir/test.md")
	if err != nil {
		t.Fatalf("ReadFile: %v", err)
	}
	if got != content {
		t.Fatalf("got %q, want %q", got, content)
	}
}

func TestRenameCollisionAndSelfMoveGuards(t *testing.T) {
	ws, err := New(t.TempDir())
	if err != nil {
		t.Fatalf("New: %v", err)
	}

	if err := ws.WriteFile("a.md", "file a"); err != nil {
		t.Fatal(err)
	}
	if err := ws.WriteFile("b.md", "file b"); err != nil {
		t.Fatal(err)
	}
	if err := ws.CreateItem("folder/sub", true); err != nil {
		t.Fatal(err)
	}

	// Creating existing folder must fail
	if err := ws.CreateItem("folder", true); err == nil {
		t.Fatal("expected error creating existing folder")
	}

	// Collision on move/rename must fail and preserve both files
	if _, err := ws.RenameItem("a.md", "b.md"); err == nil {
		t.Fatal("expected collision error renaming a.md -> b.md")
	}
	gotB, err := ws.ReadFile("b.md")
	if err != nil || gotB != "file b" {
		t.Fatalf("b.md should remain untouched, got %q (err=%v)", gotB, err)
	}

	// Moving folder into its own descendant must fail
	if _, err := ws.RenameItem("folder", "folder/sub/folder"); err == nil {
		t.Fatal("expected error moving folder into descendant")
	}
}

func TestMoveFileRewritesIncomingAndOutgoingLinks(t *testing.T) {
	ws, err := New(t.TempDir())
	if err != nil {
		t.Fatalf("New: %v", err)
	}

	if err := ws.WriteFile("assets/pic.png", "pngdata"); err != nil {
		t.Fatal(err)
	}
	if err := ws.WriteFile("sibling.md", "# Sibling\n"); err != nil {
		t.Fatal(err)
	}

	sourceContent := "" +
		"# Target Note\n\n" +
		"See [Sibling](sibling.md#top).\n" +
		"Image: ![img](assets/pic.png)\n" +
		"Web: [Example](https://example.com/sibling.md)\n" +
		"Inline code: `[Sibling](sibling.md)`\n" +
		"```md\n[Sibling](sibling.md)\n```\n"
	if err := ws.WriteFile("My Note.md", sourceContent); err != nil {
		t.Fatal(err)
	}

	indexContent := "" +
		"# Index\n\n" +
		"Link: [My Note](My%20Note.md#intro)\n" +
		"Angle: [Angle](<My Note.md#sec>)\n" +
		"Ref: [ref-note][rn]\n\n" +
		"[rn]: My%20Note.md\n" +
		"Code fence:\n~~~\n[My Note](My%20Note.md)\n~~~\n"
	if err := ws.WriteFile("index.md", indexContent); err != nil {
		t.Fatal(err)
	}

	res, err := ws.RenameItem("My Note.md", "archive/2026/My Note.md")
	if err != nil {
		t.Fatalf("RenameItem: %v", err)
	}

	if res.OldPath != "My Note.md" || res.NewPath != "archive/2026/My Note.md" || res.IsDir {
		t.Fatalf("unexpected MoveResult metadata: %+v", res)
	}
	if res.UpdatedLinks != 4 || len(res.UpdatedFiles) != 2 {
		t.Fatalf("expected 4 links in 2 files, got %d links in %v", res.UpdatedLinks, res.UpdatedFiles)
	}

	gotMoved, err := ws.ReadFile("archive/2026/My Note.md")
	if err != nil {
		t.Fatal(err)
	}
	wantMoved := "" +
		"# Target Note\n\n" +
		"See [Sibling](../../sibling.md#top).\n" +
		"Image: ![img](assets/pic.png)\n" +
		"Web: [Example](https://example.com/sibling.md)\n" +
		"Inline code: `[Sibling](sibling.md)`\n" +
		"```md\n[Sibling](sibling.md)\n```\n"
	if gotMoved != wantMoved {
		t.Fatalf("moved file content mismatch:\ngot:\n%s\nwant:\n%s", gotMoved, wantMoved)
	}

	gotIndex, err := ws.ReadFile("index.md")
	if err != nil {
		t.Fatal(err)
	}
	wantIndex := "" +
		"# Index\n\n" +
		"Link: [My Note](archive/2026/My%20Note.md#intro)\n" +
		"Angle: [Angle](<archive/2026/My Note.md#sec>)\n" +
		"Ref: [ref-note][rn]\n\n" +
		"[rn]: archive/2026/My%20Note.md\n" +
		"Code fence:\n~~~\n[My Note](My%20Note.md)\n~~~\n"
	if gotIndex != wantIndex {
		t.Fatalf("index file content mismatch:\ngot:\n%s\nwant:\n%s", gotIndex, wantIndex)
	}
}

func TestMoveFolderRewritesExternalLinksAndPreservesInternalLinks(t *testing.T) {
	ws, err := New(t.TempDir())
	if err != nil {
		t.Fatalf("New: %v", err)
	}

	if err := ws.WriteFile("root.md", "Go to [A](docs/a.md) and [B](docs/b.md)\n"); err != nil {
		t.Fatal(err)
	}
	if err := ws.WriteFile("docs/a.md", "Peer [B](b.md) and [Root](../root.md)\n"); err != nil {
		t.Fatal(err)
	}
	if err := ws.WriteFile("docs/b.md", "Back to [A](./a.md)\n"); err != nil {
		t.Fatal(err)
	}

	res, err := ws.RenameItem("docs", "nested/archive/docs")
	if err != nil {
		t.Fatalf("RenameItem folder: %v", err)
	}

	if !res.IsDir {
		t.Fatalf("expected IsDir=true, got %+v", res)
	}

	gotRoot, err := ws.ReadFile("root.md")
	if err != nil {
		t.Fatal(err)
	}
	wantRoot := "Go to [A](nested/archive/docs/a.md) and [B](nested/archive/docs/b.md)\n"
	if gotRoot != wantRoot {
		t.Fatalf("root.md mismatch:\ngot:  %q\nwant: %q", gotRoot, wantRoot)
	}

	gotA, err := ws.ReadFile("nested/archive/docs/a.md")
	if err != nil {
		t.Fatal(err)
	}
	wantA := "Peer [B](b.md) and [Root](../../../root.md)\n"
	if gotA != wantA {
		t.Fatalf("a.md mismatch:\ngot:  %q\nwant: %q", gotA, wantA)
	}

	gotB, err := ws.ReadFile("nested/archive/docs/b.md")
	if err != nil {
		t.Fatal(err)
	}
	wantB := "Back to [A](./a.md)\n"
	if gotB != wantB {
		t.Fatalf("b.md should keep unchanged internal link:\ngot:  %q\nwant: %q", gotB, wantB)
	}
}

func TestRenameDiagramLinksAndSkipExcalidrawMd(t *testing.T) {
	wsDir := t.TempDir()
	ws, err := New(wsDir)
	if err != nil {
		t.Fatalf("New failed: %v", err)
	}

	excalidrawContent := "---\nexcalidraw-plugin: parsed\n---\n# Text Elements\nSee [Note](note.md)\n%%\n## Drawing\n```json\n{\"type\":\"excalidraw\",\"elements\":[]}\n```\n%%\n"
	if err := ws.WriteFile("sketch.excalidraw.md", excalidrawContent); err != nil {
		t.Fatal(err)
	}
	if err := ws.WriteFile("flow.mmd", "flowchart TD\n  A --> B\n"); err != nil {
		t.Fatal(err)
	}
	if err := ws.WriteFile("note.md", "![Flow](flow.mmd)\n![Sketch](sketch.excalidraw.md)\n"); err != nil {
		t.Fatal(err)
	}

	// Moving note.md should not mutate sketch.excalidraw.md
	if _, err := ws.RenameItem("note.md", "docs/note.md"); err != nil {
		t.Fatalf("RenameItem note.md failed: %v", err)
	}
	gotSketch, err := ws.ReadFile("sketch.excalidraw.md")
	if err != nil {
		t.Fatal(err)
	}
	if gotSketch != excalidrawContent {
		t.Fatalf("sketch.excalidraw.md should not be modified by Markdown link rewriter:\ngot:  %q\nwant: %q", gotSketch, excalidrawContent)
	}

	// Moving flow.mmd should rewrite the embed link in docs/note.md
	if _, err := ws.RenameItem("flow.mmd", "diagrams/flow.mmd"); err != nil {
		t.Fatalf("RenameItem flow.mmd failed: %v", err)
	}
	gotNote, err := ws.ReadFile("docs/note.md")
	if err != nil {
		t.Fatal(err)
	}
	wantNote := "![Flow](../diagrams/flow.mmd)\n![Sketch](../sketch.excalidraw.md)\n"
	if gotNote != wantNote {
		t.Fatalf("docs/note.md mismatch:\ngot:  %q\nwant: %q", gotNote, wantNote)
	}
}

func TestDeleteItemGuardsWorkspaceRootAndSaveImageIsUnique(t *testing.T) {
	ws, err := New(t.TempDir())
	if err != nil {
		t.Fatalf("New: %v", err)
	}

	if err := ws.DeleteItem(""); err == nil {
		t.Fatalf("expected DeleteItem(\"\") to reject workspace root")
	}
	if err := ws.DeleteItem("."); err == nil {
		t.Fatalf("expected DeleteItem(\".\") to reject workspace root")
	}

	p1, err := ws.SaveImage("shot.png", strings.NewReader("img1"))
	if err != nil {
		t.Fatalf("SaveImage 1: %v", err)
	}
	p2, err := ws.SaveImage("shot.png", strings.NewReader("img2"))
	if err != nil {
		t.Fatalf("SaveImage 2: %v", err)
	}
	if p1 == p2 {
		t.Fatalf("expected unique filenames for rapid SaveImage calls, both got %q", p1)
	}
}
