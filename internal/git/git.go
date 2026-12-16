package git

import (
	"bytes"
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"

	"github.com/sasch/agy-md-editor/internal/workspace"
)

var commitHashRe = regexp.MustCompile(`^[0-9a-fA-F]{4,40}$`)

func validateRepoURL(cleaned string) error {
	if cleaned == "" {
		return fmt.Errorf("repository URL cannot be empty")
	}
	if strings.HasPrefix(cleaned, "-") || strings.ContainsAny(cleaned, "\x00\r\n") {
		return fmt.Errorf("invalid repository URL")
	}
	return nil
}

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

func (m *Manager) findGitBinary() string {
	if p, err := exec.LookPath("git"); err == nil {
		return p
	}
	if runtime.GOOS == "windows" {
		candidates := []string{
			`C:\Program Files\Git\cmd\git.exe`,
			`C:\Program Files (x86)\Git\cmd\git.exe`,
			filepath.Join(os.Getenv("LOCALAPPDATA"), "Programs", "Git", "cmd", "git.exe"),
			filepath.Join(os.Getenv("USERPROFILE"), "scoop", "shims", "git.exe"),
		}
		for _, c := range candidates {
			if c != "" {
				if fi, err := os.Stat(c); err == nil && !fi.IsDir() {
					return c
				}
			}
		}
	}
	return ""
}

func (m *Manager) run(args ...string) (string, error) {
	gitBin := m.findGitBinary()
	if gitBin == "" {
		return "", fmt.Errorf("git executable not found")
	}
	cmd := exec.Command(gitBin, args...)
	hideWindow(cmd)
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

	if m.findGitBinary() == "" {
		return m.goGitStatus()
	}

	out, err := m.run("-c", "core.quotepath=false", "status", "--porcelain=v1", "-b")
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
		} else {
			if code[0] != ' ' && code[0] != '?' {
				status.Staged = append(status.Staged, file)
			}
			if code[1] != ' ' && code[1] != '?' {
				status.Modified = append(status.Modified, file)
			}
		}
	}

	return status, nil
}

// NormalizeRepoURL cleans a pasted repository URL so bare GitHub URLs
// (without .git, or with /tree/..., /blob/..., /issues..., trailing slashes)
// clone reliably with both git CLI and go-git.
func NormalizeRepoURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	if strings.HasPrefix(trimmed, "http://") || strings.HasPrefix(trimmed, "https://") {
		if u, err := url.Parse(trimmed); err == nil && u.Host != "" {
			u.RawQuery = ""
			u.Fragment = ""
			parts := strings.Split(strings.Trim(u.Path, "/"), "/")
			if len(parts) >= 2 && parts[0] != "" && parts[1] != "" {
				// Strip browser navigation segments like /tree/main, /blob/..., /issues/...
				if len(parts) > 2 {
					switch parts[2] {
					case "tree", "blob", "issues", "pull", "pulls", "releases", "commits", "commit", "actions", "wiki", "settings":
						parts = parts[:2]
					}
				}
				u.Path = "/" + strings.Join(parts, "/")
				return u.String()
			}
			u.Path = strings.TrimRight(u.Path, "/")
			return u.String()
		}
	}
	return strings.TrimRight(trimmed, "/")
}

// RepoNameFromURL extracts the repository folder name from an HTTPS or SSH Git URL.
func RepoNameFromURL(repoURL string) string {
	trimmed := NormalizeRepoURL(repoURL)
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
// Falls back to pure-Go go-git when no git CLI is available on the system.
// Returns the directory path of the cloned repository.
func (m *Manager) Clone(repoURL string, intoSubfolder bool) (string, error) {
	cleaned := NormalizeRepoURL(repoURL)
	if err := validateRepoURL(cleaned); err != nil {
		return "", err
	}

	var targetDir string
	if !intoSubfolder {
		if !m.isWorkspaceEmpty() {
			return "", fmt.Errorf("workspace folder is not empty")
		}
		targetDir = m.ws.Root
	} else {
		repoName := RepoNameFromURL(cleaned)
		targetDir = filepath.Join(m.ws.Root, repoName)
		if _, err := os.Stat(targetDir); err == nil {
			return "", fmt.Errorf("subfolder %q already exists", repoName)
		}
	}

	if m.findGitBinary() == "" {
		if err := m.goGitClone(cleaned, targetDir); err != nil {
			return "", err
		}
		return targetDir, nil
	}

	if !intoSubfolder {
		if _, err := m.run("clone", "--", cleaned, "."); err != nil {
			return "", err
		}
		return m.ws.Root, nil
	}
	if _, err := m.run("clone", "--", cleaned, targetDir); err != nil {
		return "", err
	}
	return targetDir, nil
}

// CloneIntoParent clones repoURL into a new subfolder inside parentDir.
// When folderName is empty, the repository name is derived from repoURL.
// Falls back to pure-Go go-git when no git CLI is installed.
func CloneIntoParent(parentDir, repoURL, folderName string) (string, error) {
	cleaned := NormalizeRepoURL(repoURL)
	if err := validateRepoURL(cleaned); err != nil {
		return "", err
	}

	absParent, err := filepath.Abs(strings.TrimSpace(parentDir))
	if err != nil {
		return "", fmt.Errorf("invalid parent directory: %w", err)
	}
	fi, err := os.Stat(absParent)
	if err != nil || !fi.IsDir() {
		return "", fmt.Errorf("parent directory does not exist: %s", absParent)
	}

	name := strings.TrimSpace(folderName)
	if name == "" {
		name = RepoNameFromURL(cleaned)
	}
	if name == "." || name == ".." || strings.ContainsAny(name, `/\`) {
		return "", fmt.Errorf("invalid folder name: %q", name)
	}

	targetDir := filepath.Join(absParent, name)
	if _, err := os.Stat(targetDir); err == nil {
		return "", fmt.Errorf("folder %q already exists in %s", name, absParent)
	}

	ws, err := workspace.New(absParent)
	if err != nil {
		return "", err
	}
	m := New(ws)

	if m.findGitBinary() == "" {
		if err := m.goGitClone(cleaned, targetDir); err != nil {
			return "", err
		}
		return targetDir, nil
	}

	if _, err := m.run("clone", "--", cleaned, targetDir); err != nil {
		return "", err
	}
	return targetDir, nil
}

// SetRemoteURL sets or adds the origin remote URL for the active repository.
func (m *Manager) SetRemoteURL(remoteURL string) error {
	if !m.isGitRepo() {
		return fmt.Errorf("not a git repository")
	}
	cleaned := NormalizeRepoURL(remoteURL)
	if err := validateRepoURL(cleaned); err != nil {
		return fmt.Errorf("remote URL is invalid: %w", err)
	}

	if m.findGitBinary() == "" {
		return m.goGitSetRemoteURL(cleaned)
	}

	if _, err := m.run("remote", "get-url", "origin"); err == nil {
		_, err = m.run("remote", "set-url", "origin", "--", cleaned)
		return err
	}
	_, err := m.run("remote", "add", "origin", "--", cleaned)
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
	if m.findGitBinary() == "" {
		return m.goGitHistory(limit)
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
	if !commitHashRe.MatchString(h) {
		return nil, fmt.Errorf("invalid commit hash %q", h)
	}
	if m.findGitBinary() == "" {
		return m.goGitCommitDetail(h)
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
	if m.findGitBinary() == "" {
		return fmt.Errorf("Git CLI is not installed — local Git is required to commit or push")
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
	if m.findGitBinary() == "" {
		return fmt.Errorf("Git CLI is not installed — local Git is required to commit or push")
	}
	_, err := m.run("push")
	return err
}

func (m *Manager) Pull() error {
	if !m.isGitRepo() {
		return fmt.Errorf("not a git repository")
	}
	if m.findGitBinary() == "" {
		return m.goGitPull()
	}
	_, err := m.run("pull")
	return err
}
