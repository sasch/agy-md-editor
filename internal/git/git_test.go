package git

import (
	"path/filepath"
	"testing"

	"github.com/sasch/agy-md-editor/internal/workspace"
)

func TestNormalizeRepoURL(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"https://github.com/sasch/agy-md-editor", "https://github.com/sasch/agy-md-editor"},
		{"https://github.com/sasch/agy-md-editor/", "https://github.com/sasch/agy-md-editor"},
		{"https://github.com/sasch/agy-md-editor.git", "https://github.com/sasch/agy-md-editor.git"},
		{"https://github.com/sasch/agy-md-editor/tree/main", "https://github.com/sasch/agy-md-editor"},
		{"https://github.com/sasch/agy-md-editor/blob/main/README.md", "https://github.com/sasch/agy-md-editor"},
		{"https://github.com/sasch/agy-md-editor/issues/11", "https://github.com/sasch/agy-md-editor"},
		{"git@github.com:sasch/agy-md-editor.git", "git@github.com:sasch/agy-md-editor.git"},
	}

	for _, tc := range cases {
		if got := NormalizeRepoURL(tc.in); got != tc.want {
			t.Errorf("NormalizeRepoURL(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestGoGitFallbackWithoutPATH(t *testing.T) {
	// Simulate an environment with no git binary on PATH
	t.Setenv("PATH", "")

	repoRoot, err := filepath.Abs("../..")
	if err != nil {
		t.Fatalf("resolve repo root: %v", err)
	}
	ws, err := workspace.New(repoRoot)
	if err != nil {
		t.Fatalf("workspace.New: %v", err)
	}
	gm := New(ws)

	if bin := gm.findGitBinary(); bin != "" {
		t.Fatalf("expected empty git binary with empty PATH, got %q", bin)
	}

	status, err := gm.Status()
	if err != nil {
		t.Fatalf("Status() failed: %v", err)
	}
	if !status.IsRepo {
		t.Fatalf("expected IsRepo=true")
	}
	if status.Branch == "" {
		t.Fatalf("expected non-empty Branch")
	}
	if status.RemoteURL == "" {
		t.Fatalf("expected non-empty RemoteURL")
	}

	history, err := gm.History(20)
	if err != nil {
		t.Fatalf("History() failed: %v", err)
	}
	if len(history.Commits) == 0 {
		t.Fatalf("expected non-empty commits")
	}
	if len(history.Tags) == 0 {
		t.Fatalf("expected non-empty version tags")
	}

	detail, err := gm.CommitDetail(history.Commits[0].Hash)
	if err != nil {
		t.Fatalf("CommitDetail() failed: %v", err)
	}
	if detail.Body == "" {
		t.Fatalf("expected non-empty commit body")
	}
}
