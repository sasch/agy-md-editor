package search

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/sasch/agy-md-editor/internal/workspace"
)

func TestSearchContentEmptyAndZeroMatchesReturnNonNilSlice(t *testing.T) {
	ws, err := workspace.New(t.TempDir())
	if err != nil {
		t.Fatalf("workspace.New: %v", err)
	}
	if err := ws.WriteFile("note.md", "hello world\n"); err != nil {
		t.Fatal(err)
	}

	// Empty / whitespace query returns empty non-nil slice
	emptyRes, err := SearchContent(ws, "   ")
	if err != nil {
		t.Fatalf("empty query error: %v", err)
	}
	if emptyRes == nil || len(emptyRes) != 0 {
		t.Fatalf("expected non-nil empty slice for blank query, got %#v", emptyRes)
	}

	// Zero matches returns empty non-nil slice that serializes to JSON []
	zeroRes, err := SearchContent(ws, "does-not-exist")
	if err != nil {
		t.Fatalf("zero match error: %v", err)
	}
	if zeroRes == nil || len(zeroRes) != 0 {
		t.Fatalf("expected non-nil empty slice, got %#v", zeroRes)
	}
	raw, err := json.Marshal(zeroRes)
	if err != nil {
		t.Fatal(err)
	}
	if string(raw) != "[]" {
		t.Fatalf("expected JSON [], got %s", string(raw))
	}
}

func TestSearchContentLongLineAndHiddenRoot(t *testing.T) {
	base := t.TempDir()
	hiddenRoot := filepath.Join(base, ".hidden-vault")
	if err := os.MkdirAll(hiddenRoot, 0755); err != nil {
		t.Fatal(err)
	}
	ws, err := workspace.New(hiddenRoot)
	if err != nil {
		t.Fatalf("workspace.New: %v", err)
	}

	// Line > 64KB (default bufio.Scanner limit) followed by target token on line 2
	longLine := strings.Repeat("a", 128*1024)
	content := longLine + "\nneedle-after-long-line\n"
	if err := ws.WriteFile("big.md", content); err != nil {
		t.Fatal(err)
	}
	// Hidden files inside the workspace should still be ignored
	if err := ws.WriteFile(".secret.md", "needle-after-long-line\n"); err != nil {
		t.Fatal(err)
	}

	results, err := SearchContent(ws, "NEEDLE-AFTER-LONG-LINE")
	if err != nil {
		t.Fatalf("SearchContent: %v", err)
	}
	if len(results) != 1 || results[0].Path != "big.md" {
		t.Fatalf("expected single match in big.md, got %+v", results)
	}
	if len(results[0].Matches) != 1 || results[0].Matches[0].LineNumber != 2 {
		t.Fatalf("expected match on line 2, got %+v", results[0].Matches)
	}
}
