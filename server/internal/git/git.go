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
	IsRepo    bool     `json:"isRepo"`
	Branch    string   `json:"branch"`
	Clean     bool     `json:"clean"`
	Modified  []string `json:"modified"`
	Staged    []string `json:"staged"`
	Untracked []string `json:"untracked"`
	Ahead     int      `json:"ahead"`
	Behind    int      `json:"behind"`
}

type Manager struct {
	ws *workspace.Workspace
}

func New(ws *workspace.Workspace) *Manager {
	return &Manager{ws: ws}
}

func (m *Manager) isGitRepo() bool {
	gitDir := filepath.Join(m.ws.Root, ".git")
	fi, err := os.Stat(gitDir)
	return err == nil && fi.IsDir()
}

func (m *Manager) run(args ...string) (string, error) {
	cmd := exec.Command("git", args...)
	cmd.Dir = m.ws.Root
	var out, stderr bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("%v: %s", err, stderr.String())
	}
	return strings.TrimSpace(out.String()), nil
}

func (m *Manager) Status() (*GitStatus, error) {
	if !m.isGitRepo() {
		return &GitStatus{IsRepo: false}, nil
	}

	out, err := m.run("status", "--porcelain=v1", "-b")
	if err != nil {
		return &GitStatus{IsRepo: false}, nil
	}

	status := &GitStatus{
		IsRepo:    true,
		Branch:    "main",
		Clean:     true,
		Modified:  []string{},
		Staged:    []string{},
		Untracked: []string{},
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
				status.Branch = branchPart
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
