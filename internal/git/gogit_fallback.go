package git

import (
	"fmt"
	"sort"
	"strings"
	"time"

	gogit "github.com/go-git/go-git/v5"
	"github.com/go-git/go-git/v5/config"
	"github.com/go-git/go-git/v5/plumbing"
	"github.com/go-git/go-git/v5/plumbing/object"
)

func (m *Manager) goGitStatus() (*GitStatus, error) {
	repo, err := gogit.PlainOpen(m.ws.Root)
	if err != nil {
		return &GitStatus{
			IsRepo:         false,
			WorkspaceEmpty: m.isWorkspaceEmpty(),
			Modified:       []string{},
			Staged:         []string{},
			Untracked:      []string{},
		}, nil
	}

	branch := "HEAD"
	if head, err := repo.Head(); err == nil {
		if head.Name().IsBranch() {
			branch = head.Name().Short()
		} else {
			branch = head.Hash().String()[:7]
		}
	}

	remoteURL := ""
	if remote, err := repo.Remote("origin"); err == nil {
		if urls := remote.Config().URLs; len(urls) > 0 {
			remoteURL = urls[0]
		}
	}

	status := &GitStatus{
		IsRepo:         true,
		Branch:         branch,
		RemoteURL:      remoteURL,
		WorkspaceEmpty: false,
		Clean:          true,
		Modified:       []string{},
		Staged:         []string{},
		Untracked:      []string{},
	}

	if wt, err := repo.Worktree(); err == nil {
		if wtStatus, err := wt.Status(); err == nil {
			for file, fs := range wtStatus {
				if fs.Staging == gogit.Untracked || fs.Worktree == gogit.Untracked {
					status.Untracked = append(status.Untracked, file)
					status.Clean = false
				} else if fs.Staging != gogit.Unmodified && fs.Staging != gogit.Untracked {
					status.Staged = append(status.Staged, file)
					status.Clean = false
				} else if fs.Worktree != gogit.Unmodified {
					status.Modified = append(status.Modified, file)
					status.Clean = false
				}
			}
			sort.Strings(status.Modified)
			sort.Strings(status.Staged)
			sort.Strings(status.Untracked)
		}
	}

	return status, nil
}

func (m *Manager) goGitClone(url, targetDir string) error {
	_, err := gogit.PlainClone(targetDir, false, &gogit.CloneOptions{
		URL: url,
	})
	if err != nil {
		msg := err.Error()
		if strings.Contains(strings.ToLower(msg), "authentication required") {
			return fmt.Errorf("authentication required — without local Git CLI installed, only public HTTPS repositories can be cloned")
		}
		return err
	}
	return nil
}

func (m *Manager) goGitPull() error {
	repo, err := gogit.PlainOpen(m.ws.Root)
	if err != nil {
		return fmt.Errorf("not a git repository")
	}
	wt, err := repo.Worktree()
	if err != nil {
		return err
	}
	err = wt.Pull(&gogit.PullOptions{
		RemoteName: "origin",
	})
	if err == gogit.NoErrAlreadyUpToDate {
		return nil
	}
	if err != nil {
		msg := err.Error()
		if strings.Contains(strings.ToLower(msg), "authentication required") {
			return fmt.Errorf("authentication required — without local Git CLI installed, only public HTTPS repositories can be pulled")
		}
		return err
	}
	return nil
}

func (m *Manager) goGitSetRemoteURL(url string) error {
	repo, err := gogit.PlainOpen(m.ws.Root)
	if err != nil {
		return fmt.Errorf("not a git repository")
	}
	_ = repo.DeleteRemote("origin")
	_, err = repo.CreateRemote(&config.RemoteConfig{
		Name: "origin",
		URLs: []string{url},
	})
	return err
}

func formatRelativeTime(t time.Time) string {
	d := time.Since(t)
	if d < 0 {
		d = 0
	}
	switch {
	case d < time.Minute:
		return "just now"
	case d < time.Hour:
		m := int(d.Minutes())
		if m == 1 {
			return "1 minute ago"
		}
		return fmt.Sprintf("%d minutes ago", m)
	case d < 24*time.Hour:
		h := int(d.Hours())
		if h == 1 {
			return "1 hour ago"
		}
		return fmt.Sprintf("%d hours ago", h)
	case d < 30*24*time.Hour:
		days := int(d.Hours() / 24)
		if days == 1 {
			return "1 day ago"
		}
		return fmt.Sprintf("%d days ago", days)
	case d < 365*24*time.Hour:
		months := int(d.Hours() / (24 * 30))
		if months == 1 {
			return "1 month ago"
		}
		return fmt.Sprintf("%d months ago", months)
	default:
		years := int(d.Hours() / (24 * 365))
		if years == 1 {
			return "1 year ago"
		}
		return fmt.Sprintf("%d years ago", years)
	}
}

func (m *Manager) goGitHistory(limit int) (*GitHistory, error) {
	repo, err := gogit.PlainOpen(m.ws.Root)
	if err != nil {
		return &GitHistory{
			Commits:  []GitCommitNode{},
			Branches: []string{},
			Tags:     []string{},
		}, nil
	}

	if limit <= 0 {
		limit = 50
	}

	headHash := ""
	if head, err := repo.Head(); err == nil {
		headHash = head.Hash().String()
	}

	branchesByHash := map[string][]string{}
	localByHash := map[string]map[string]bool{}
	tagsByHash := map[string][]string{}
	allBranches := []string{}
	allTags := []string{}
	startHashes := []plumbing.Hash{}
	seenStart := map[plumbing.Hash]bool{}

	addStart := func(h plumbing.Hash) {
		if !seenStart[h] {
			seenStart[h] = true
			startHashes = append(startHashes, h)
		}
	}

	if refs, err := repo.References(); err == nil {
		_ = refs.ForEach(func(ref *plumbing.Reference) error {
			if ref.Type() != plumbing.HashReference {
				return nil
			}
			name := ref.Name()
			h := ref.Hash()

			switch {
			case name.IsBranch():
				short := name.Short()
				allBranches = append(allBranches, short)
				hs := h.String()
				branchesByHash[hs] = append(branchesByHash[hs], short)
				if localByHash[hs] == nil {
					localByHash[hs] = map[string]bool{}
				}
				localByHash[hs][short] = true
				addStart(h)
			case name.IsRemote():
				short := name.Short()
				if strings.HasSuffix(short, "/HEAD") {
					return nil
				}
				addStart(h)
			case name.IsTag():
				tagName := name.Short()
				allTags = append(allTags, tagName)
				targetHash := h
				// Dereference annotated tags to their commit hash
				if tagObj, err := repo.TagObject(h); err == nil {
					if c, err := tagObj.Commit(); err == nil {
						targetHash = c.Hash
					}
				}
				hs := targetHash.String()
				tagsByHash[hs] = append(tagsByHash[hs], tagName)
				addStart(targetHash)
			}
			return nil
		})
	}

	// Second pass for remote-only branches not already covered by a local branch on the same commit
	if refs, err := repo.References(); err == nil {
		_ = refs.ForEach(func(ref *plumbing.Reference) error {
			if ref.Type() != plumbing.HashReference || !ref.Name().IsRemote() {
				return nil
			}
			short := ref.Name().Short()
			if strings.HasSuffix(short, "/HEAD") {
				return nil
			}
			hs := ref.Hash().String()
			branchOnly := short
			if idx := strings.Index(short, "/"); idx != -1 {
				branchOnly = short[idx+1:]
			}
			if localByHash[hs] == nil || !localByHash[hs][branchOnly] {
				branchesByHash[hs] = append(branchesByHash[hs], short)
			}
			return nil
		})
	}

	// BFS / collect reachable commits from all refs
	visited := map[string]*object.Commit{}
	queue := append([]plumbing.Hash{}, startHashes...)
	// Cap total traversal for responsiveness on very large repos
	maxTraverse := limit * 10
	if maxTraverse < 500 {
		maxTraverse = 500
	}

	for len(queue) > 0 && len(visited) < maxTraverse {
		h := queue[0]
		queue = queue[1:]
		hs := h.String()
		if _, ok := visited[hs]; ok {
			continue
		}
		c, err := repo.CommitObject(h)
		if err != nil {
			continue
		}
		visited[hs] = c
		for _, p := range c.ParentHashes {
			if _, ok := visited[p.String()]; !ok {
				queue = append(queue, p)
			}
		}
	}

	sorted := make([]*object.Commit, 0, len(visited))
	for _, c := range visited {
		sorted = append(sorted, c)
	}
	sort.Slice(sorted, func(i, j int) bool {
		return sorted[i].Committer.When.After(sorted[j].Committer.When)
	})

	hasMore := false
	if len(sorted) > limit {
		hasMore = true
		sorted = sorted[:limit]
	}

	commits := make([]GitCommitNode, 0, len(sorted))
	for _, c := range sorted {
		hs := c.Hash.String()
		shortHash := hs
		if len(shortHash) > 7 {
			shortHash = shortHash[:7]
		}
		parents := make([]string, 0, len(c.ParentHashes))
		for _, p := range c.ParentHashes {
			parents = append(parents, p.String())
		}
		subject := strings.SplitN(strings.TrimSpace(c.Message), "\n", 2)[0]
		branches := branchesByHash[hs]
		if branches == nil {
			branches = []string{}
		}
		tags := tagsByHash[hs]
		if tags == nil {
			tags = []string{}
		}

		commits = append(commits, GitCommitNode{
			Hash:      hs,
			ShortHash: shortHash,
			Parents:   parents,
			Author:    c.Author.Name,
			Date:      c.Author.When.Format("2006-01-02"),
			RelDate:   formatRelativeTime(c.Author.When),
			Subject:   subject,
			Branches:  branches,
			Tags:      tags,
			IsHead:    hs == headHash,
		})
	}

	sort.Strings(allBranches)
	sort.Strings(allTags)

	return &GitHistory{
		Commits:  commits,
		HasMore:  hasMore,
		Branches: allBranches,
		Tags:     allTags,
	}, nil
}

func (m *Manager) goGitCommitDetail(hash string) (*GitCommitDetail, error) {
	repo, err := gogit.PlainOpen(m.ws.Root)
	if err != nil {
		return nil, fmt.Errorf("not a git repository")
	}

	c, err := repo.CommitObject(plumbing.NewHash(hash))
	if err != nil {
		return nil, err
	}

	commitTree, err := c.Tree()
	if err != nil {
		return nil, err
	}

	var parentTree *object.Tree
	if len(c.ParentHashes) > 0 {
		if parent, err := repo.CommitObject(c.ParentHashes[0]); err == nil {
			parentTree, _ = parent.Tree()
		}
	}

	files := []GitCommitFile{}
	changes, err := object.DiffTree(parentTree, commitTree)
	if err == nil {
		for _, ch := range changes {
			action, err := ch.Action()
			if err != nil {
				continue
			}
			status := "M"
			path := ch.To.Name
			switch action.String() {
			case "Insert":
				status = "A"
				path = ch.To.Name
			case "Delete":
				status = "D"
				path = ch.From.Name
			default:
				status = "M"
				if path == "" {
					path = ch.From.Name
				}
			}
			files = append(files, GitCommitFile{
				Status: status,
				Path:   path,
			})
		}
	}

	return &GitCommitDetail{
		Hash:  hash,
		Body:  strings.TrimSpace(c.Message),
		Files: files,
	}, nil
}
