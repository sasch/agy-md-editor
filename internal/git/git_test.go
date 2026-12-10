package git

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	gogit "github.com/go-git/go-git/v5"
	"github.com/go-git/go-git/v5/plumbing/object"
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

func TestGoGitPullWithoutPATH(t *testing.T) {
	tmp := t.TempDir()
	originDir := filepath.Join(tmp, "origin")
	cloneDir := filepath.Join(tmp, "clone")

	// Create an origin repo with an initial commit
	originRepo, err := gogit.PlainInit(originDir, false)
	if err != nil {
		t.Fatalf("init origin: %v", err)
	}
	originWT, err := originRepo.Worktree()
	if err != nil {
		t.Fatalf("origin worktree: %v", err)
	}
	if err := os.WriteFile(filepath.Join(originDir, "a.md"), []byte("# Hello\n"), 0644); err != nil {
		t.Fatalf("write a.md: %v", err)
	}
	if _, err := originWT.Add("a.md"); err != nil {
		t.Fatalf("add a.md: %v", err)
	}
	sig := &object.Signature{Name: "Test", Email: "test@example.com", When: time.Now()}
	if _, err := originWT.Commit("initial", &gogit.CommitOptions{Author: sig}); err != nil {
		t.Fatalf("commit initial: %v", err)
	}

	// Clone into cloneDir using pure-Go goGitClone
	if err := os.MkdirAll(cloneDir, 0755); err != nil {
		t.Fatalf("mkdir cloneDir: %v", err)
	}
	ws, err := workspace.New(cloneDir)
	if err != nil {
		t.Fatalf("workspace.New: %v", err)
	}
	gm := New(ws)
	if err := gm.goGitClone(originDir, cloneDir); err != nil {
		t.Fatalf("goGitClone() failed: %v", err)
	}

	// Add a second commit to origin
	if err := os.WriteFile(filepath.Join(originDir, "b.md"), []byte("# Second\n"), 0644); err != nil {
		t.Fatalf("write b.md: %v", err)
	}
	if _, err := originWT.Add("b.md"); err != nil {
		t.Fatalf("add b.md: %v", err)
	}
	if _, err := originWT.Commit("add b.md", &gogit.CommitOptions{Author: sig}); err != nil {
		t.Fatalf("commit second: %v", err)
	}

	// Pull using pure-Go goGitPull
	if err := gm.goGitPull(); err != nil {
		t.Fatalf("goGitPull() failed: %v", err)
	}
	if _, err := os.Stat(filepath.Join(cloneDir, "b.md")); err != nil {
		t.Fatalf("expected b.md after goGitPull(): %v", err)
	}

	// Second goGitPull() should succeed cleanly (NoErrAlreadyUpToDate)
	if err := gm.goGitPull(); err != nil {
		t.Fatalf("second goGitPull() (already up to date) should not fail: %v", err)
	}
}

func TestOptionInjectionGuards(t *testing.T) {
	ws, err := workspace.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	gm := New(ws)

	if _, err := gm.Clone("--upload-pack=touch /tmp/pwn", false); err == nil {
		t.Fatalf("expected Clone to reject flag-like URL")
	}

	// Initialize a minimal repo so SetRemoteURL & CommitDetail reach validation
	if _, err := gogit.PlainInit(ws.Root, false); err != nil {
		t.Fatal(err)
	}
	if err := gm.SetRemoteURL("--evil-flag"); err == nil {
		t.Fatalf("expected SetRemoteURL to reject flag-like URL")
	}
	if _, err := gm.CommitDetail("--format=%H"); err == nil {
		t.Fatalf("expected CommitDetail to reject non-hex flag hash")
	}
}
