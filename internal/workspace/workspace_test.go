package workspace

import (
	"os"
	"path/filepath"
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
