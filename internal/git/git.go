package git

import (
	"bytes"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/sasch/agy-md-editor/internal/workspace"
)

type GitStatus struct {
	IsRepo         bool     `json:"isRepo"`
	Branch         string   `json:"branch"`
	RemoteURL      string   `json:"remoteUrl"`
	WorkspaceEmpty bool     `json:"workspaceEmpty"`
	Clean          bool     `json:"clean"`
	Modified       []string `json:"modified"`
	Staged         []string `json:"staged"`
	Untracked      []string `json:"untracked"`
	Ahead          int      `json:"ahead"`
	Behind         int      `json:"behind"`
}

type GitCommitNode struct {
	Hash      string   `json:"hash"`
	ShortHash string   `json:"shortHash"`
	Parents   []string `json:"parents"`
	Author    string   `json:"author"`
	Date      string   `json:"date"`
	RelDate   string   `json:"relDate"`
	Subject   string   `json:"subject"`
	Branches  []string `json:"branches"`
	Tags      []string `json:"tags"`
	IsHead    bool     `json:"isHead"`
}

type GitHistory struct {
	Commits  []GitCommitNode `json:"commits"`
	HasMore  bool            `json:"hasMore"`
	Branches []string        `json:"branches"`
	Tags     []string        `json:"tags"`
}

type GitCommitFile struct {
	Status string `json:"status"`
	Path   string `json:"path"`
}

type GitCommitDetail struct {
	Hash  string          `json:"hash"`
	Body  string          `json:"body"`
	Files []GitCommitFile `json:"files"`
}

type Manager struct {
	ws *workspace.Workspace
}

func New(ws *workspace.Workspace) *Manager {
	return &Manager{ws: ws}
}

func (m *Manager) isGitRepo() bool {
	gitDir := filepath.Join(m.ws.Root, ".git")
	_, err := os.Stat(gitDir)
	return err == nil
}

func (m *Manager) isWorkspaceEmpty() bool {
	entries, err := os.ReadDir(m.ws.Root)
	if err != nil {
		return false
	}
	return len(entries) == 0
}

func (m *Manager) run(args ...string) (string, error) {
	cmd := exec.Command("git", args...)
	cmd.Dir = m.ws.Root
	var out, stderr bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		errMsg := strings.TrimSpace(stderr.String())
		if errMsg != "" {
			return "", fmt.Errorf("%s", errMsg)
		}
		return "", err
	}
	return strings.TrimSpace(out.String()), nil
}

func (m *Manager) Status() (*GitStatus, error) {
	if !m.isGitRepo() {
		return &GitStatus{
			IsRepo:         false,
			WorkspaceEmpty: m.isWorkspaceEmpty(),
			Modified:       []string{},
			Staged:         []string{},
			Untracked:      []string{},
		}, nil
	}

	out, err := m.run("status", "--porcelain=v1", "-b")
	if err != nil {
		return &GitStatus{
			IsRepo:         false,
			WorkspaceEmpty: m.isWorkspaceEmpty(),
			Modified:       []string{},
			Staged:         []string{},
			Untracked:      []string{},
		}, nil
	}

	remoteURL, _ := m.run("remote", "get-url", "origin")

	status := &GitStatus{
		IsRepo:         true,
		Branch:         "main",
		RemoteURL:      remoteURL,
		WorkspaceEmpty: false,
		Clean:          true,
		Modified:       []string{},
		Staged:         []string{},
		Untracked:      []string{},
	}

	lines := strings.Split(out, "\n")
	for _, line := range lines {
		if strings.HasPrefix(line, "##") {
			// e.g. ## main...origin/main [ahead 1, behind 2]
			branchPart := strings.TrimPrefix(line, "## ")
			if strings.Contains(branchPart, "...") {
				parts := strings.Split(branchPart, "...")
				status.Branch = parts[0]
				if strings.Contains(parts[1], "[ahead ") {
					aheadPart := parts[1][strings.Index(parts[1], "[ahead ")+7:]
					if end := strings.IndexAny(aheadPart, ",]"); end != -1 {
						status.Ahead, _ = strconv.Atoi(aheadPart[:end])
					}
				}
				if strings.Contains(parts[1], "behind ") {
					behindPart := parts[1][strings.Index(parts[1], "behind ")+7:]
					if end := strings.Index(behindPart, "]"); end != -1 {
						status.Behind, _ = strconv.Atoi(behindPart[:end])
					}
				}
			} else {
				status.Branch = strings.TrimPrefix(branchPart, "No commits yet on ")
			}
			continue
		}

		if len(line) < 3 {
			continue
		}

		code := line[0:2]
		file := strings.TrimSpace(line[3:])

		status.Clean = false
		if code == "??" {
			status.Untracked = append(status.Untracked, file)
		} else if code[0] != ' ' && code[0] != '?' {
			status.Staged = append(status.Staged, file)
		} else {
			status.Modified = append(status.Modified, file)
		}
	}

	return status, nil
}

// RepoNameFromURL extracts the repository folder name from an HTTPS or SSH Git URL.
func RepoNameFromURL(repoURL string) string {
	trimmed := strings.TrimSpace(repoURL)
	trimmed = strings.TrimRight(trimmed, "/")
	trimmed = strings.TrimSuffix(trimmed, ".git")
	if idx := strings.LastIndexAny(trimmed, "/:"); idx != -1 {
		name := trimmed[idx+1:]
		if name != "" && name != "." && name != ".." {
			return name
		}
	}
	return "repository"
}

// Clone clones repoURL either directly into the open workspace root (when empty)
// or into a `<repo-name>/` subfolder inside the workspace root.
// Returns the directory path of the cloned repository.
func (m *Manager) Clone(repoURL string, intoSubfolder bool) (string, error) {
	url := strings.TrimSpace(repoURL)
	if url == "" {
		return "", fmt.Errorf("repository URL cannot be empty")
	}

	if !intoSubfolder {
		if !m.isWorkspaceEmpty() {
			return "", fmt.Errorf("workspace folder is not empty")
		}
		if _, err := m.run("clone", url, "."); err != nil {
			return "", err
		}
		return m.ws.Root, nil
	}

	repoName := RepoNameFromURL(url)
	targetDir := filepath.Join(m.ws.Root, repoName)
	if _, err := os.Stat(targetDir); err == nil {
		return "", fmt.Errorf("subfolder %q already exists", repoName)
	}
	if _, err := m.run("clone", url, targetDir); err != nil {
		return "", err
	}
	return targetDir, nil
}

// SetRemoteURL sets or adds the origin remote URL for the active repository.
func (m *Manager) SetRemoteURL(remoteURL string) error {
	if !m.isGitRepo() {
		return fmt.Errorf("not a git repository")
	}
	url := strings.TrimSpace(remoteURL)
	if url == "" {
		return fmt.Errorf("remote URL cannot be empty")
	}

	if _, err := m.run("remote", "get-url", "origin"); err == nil {
		_, err = m.run("remote", "set-url", "origin", url)
		return err
	}
	_, err := m.run("remote", "add", "origin", url)
	return err
}

// History returns the commit graph across all branches and tags (read-only).
func (m *Manager) History(limit int) (*GitHistory, error) {
	if !m.isGitRepo() {
		return &GitHistory{
			Commits:  []GitCommitNode{},
			Branches: []string{},
			Tags:     []string{},
		}, nil
	}
	if limit <= 0 {
		limit = 50
	}

	// Fetch limit+1 commits to detect whether more history exists.
	fetchCount := strconv.Itoa(limit + 1)
	out, err := m.run(
		"log",
		"--all",
		"--topo-order",
		"--decorate=full",
		"--date=short",
		"--format=%H%x1f%h%x1f%P%x1f%an%x1f%ad%x1f%ar%x1f%D%x1f%s",
		"-n", fetchCount,
	)
	if err != nil {
		// Empty repository with no commits yet
		if strings.Contains(err.Error(), "does not have any commits yet") ||
			strings.Contains(err.Error(), "bad default revision") {
			return &GitHistory{
				Commits:  []GitCommitNode{},
				Branches: []string{},
				Tags:     []string{},
			}, nil
		}
		return nil, err
	}

	history := &GitHistory{
		Commits:  []GitCommitNode{},
		Branches: []string{},
		Tags:     []string{},
	}

	if out != "" {
		lines := strings.Split(out, "\n")
		if len(lines) > limit {
			history.HasMore = true
			lines = lines[:limit]
		}

		for _, line := range lines {
			if strings.TrimSpace(line) == "" {
				continue
			}
			parts := strings.SplitN(line, "\x1f", 8)
			if len(parts) < 8 {
				continue
			}

			var parents []string
			if strings.TrimSpace(parts[2]) != "" {
				parents = strings.Fields(parts[2])
			} else {
				parents = []string{}
			}

			branches, tags, isHead := parseDecorations(parts[6])

			history.Commits = append(history.Commits, GitCommitNode{
				Hash:      parts[0],
				ShortHash: parts[1],
				Parents:   parents,
				Author:    parts[3],
				Date:      parts[4],
				RelDate:   parts[5],
				Subject:   parts[7],
				Branches:  branches,
				Tags:      tags,
				IsHead:    isHead,
			})
		}
	}

	if branchOut, err := m.run("branch", "--format=%(refname:short)"); err == nil && branchOut != "" {
		for _, b := range strings.Split(branchOut, "\n") {
			if b = strings.TrimSpace(b); b != "" {
				history.Branches = append(history.Branches, b)
			}
		}
	}

	if tagOut, err := m.run("tag", "--sort=-creatordate"); err == nil && tagOut != "" {
		for _, t := range strings.Split(tagOut, "\n") {
			if t = strings.TrimSpace(t); t != "" {
				history.Tags = append(history.Tags, t)
			}
		}
	}

	return history, nil
}

func parseDecorations(raw string) (branches []string, tags []string, isHead bool) {
	branches = []string{}
	tags = []string{}
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return branches, tags, false
	}

	localSeen := map[string]bool{}
	var remoteCandidates []string

	for _, token := range strings.Split(raw, ",") {
		ref := strings.TrimSpace(token)
		if ref == "" {
			continue
		}
		if strings.HasPrefix(ref, "HEAD -> ") {
			isHead = true
			ref = strings.TrimPrefix(ref, "HEAD -> ")
		} else if ref == "HEAD" {
			isHead = true
			continue
		}

		if strings.HasPrefix(ref, "tag: ") {
			tag := strings.TrimPrefix(ref, "tag: ")
			tag = strings.TrimPrefix(tag, "refs/tags/")
			tags = append(tags, tag)
		} else if strings.HasPrefix(ref, "refs/heads/") {
			name := strings.TrimPrefix(ref, "refs/heads/")
			branches = append(branches, name)
			localSeen[name] = true
		} else if strings.HasPrefix(ref, "refs/remotes/") {
			remote := strings.TrimPrefix(ref, "refs/remotes/")
			if strings.HasSuffix(remote, "/HEAD") {
				continue
			}
			remoteCandidates = append(remoteCandidates, remote)
		}
	}

	// Only include remote branch badges when there isn't already a matching local branch on the same commit.
	for _, remote := range remoteCandidates {
		short := remote
		if idx := strings.Index(remote, "/"); idx != -1 {
			short = remote[idx+1:]
		}
		if !localSeen[short] {
			branches = append(branches, remote)
		}
	}

	return branches, tags, isHead
}

// CommitDetail returns the full commit message body and changed file list for a commit.
func (m *Manager) CommitDetail(hash string) (*GitCommitDetail, error) {
	if !m.isGitRepo() {
		return nil, fmt.Errorf("not a git repository")
	}
	h := strings.TrimSpace(hash)
	if h == "" {
		return nil, fmt.Errorf("commit hash cannot be empty")
	}

	body, err := m.run("show", "-s", "--format=%B", h)
	if err != nil {
		return nil, err
	}

	filesOut, err := m.run("diff-tree", "--no-commit-id", "--name-status", "-r", "--root", h)
	if err != nil {
		return nil, err
	}

	files := []GitCommitFile{}
	if filesOut != "" {
		for _, line := range strings.Split(filesOut, "\n") {
			fields := strings.Split(line, "\t")
			if len(fields) >= 2 {
				status := fields[0]
				path := fields[len(fields)-1]
				files = append(files, GitCommitFile{
					Status: status,
					Path:   path,
				})
			}
		}
	}

	return &GitCommitDetail{
		Hash:  h,
		Body:  body,
		Files: files,
	}, nil
}

func (m *Manager) Commit(message string) error {
	if !m.isGitRepo() {
		return fmt.Errorf("not a git repository")
	}
	if _, err := m.run("add", "-A"); err != nil {
		return err
	}
	_, err := m.run("commit", "-m", message)
	return err
}

func (m *Manager) Push() error {
	if !m.isGitRepo() {
		return fmt.Errorf("not a git repository")
	}
	_, err := m.run("push")
	return err
}

func (m *Manager) Pull() error {
	if !m.isGitRepo() {
		return fmt.Errorf("not a git repository")
	}
	_, err := m.run("pull")
	return err
}
