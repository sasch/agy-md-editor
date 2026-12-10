package workspace

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type FileNode struct {
	Name     string      `json:"name"`
	Path     string      `json:"path"` // relative to workspace root
	IsDir    bool        `json:"isDir"`
	Size     int64       `json:"size,omitempty"`
	ModTime  string      `json:"modTime,omitempty"`
	Children []*FileNode `json:"children,omitempty"`
}

type Workspace struct {
	Root string
}

func New(root string) (*Workspace, error) {
	abs, err := filepath.Abs(root)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(abs, 0755); err != nil {
		return nil, err
	}
	return &Workspace{Root: abs}, nil
}

// ResolvePath safely resolves relative paths inside the workspace root
func (w *Workspace) ResolvePath(rel string) (string, error) {
	cleanRel := filepath.Clean(rel)
	target := filepath.Join(w.Root, cleanRel)
	relCheck, err := filepath.Rel(w.Root, target)
	if err != nil || relCheck == ".." || strings.HasPrefix(relCheck, ".."+string(os.PathSeparator)) {
		return "", fmt.Errorf("access denied: path escapes workspace")
	}
	return target, nil
}

// BuildTree returns the recursive FileNode hierarchy of the workspace
func (w *Workspace) BuildTree() (*FileNode, error) {
	rootNode := &FileNode{
		Name:     filepath.Base(w.Root),
		Path:     "",
		IsDir:    true,
		Children: []*FileNode{},
	}

	err := w.walkDir(w.Root, "", rootNode)
	return rootNode, err
}

func (w *Workspace) walkDir(absCurrent string, relCurrent string, parent *FileNode) error {
	entries, err := os.ReadDir(absCurrent)
	if err != nil {
		return err
	}

	for _, entry := range entries {
		name := entry.Name()
		// Skip hidden, git, and node_modules
		if strings.HasPrefix(name, ".") || name == "node_modules" || name == "dist" || name == "vendor" {
			continue
		}

		relPath := filepath.Join(relCurrent, name)
		absPath := filepath.Join(absCurrent, name)
		info, err := entry.Info()
		if err != nil {
			continue
		}

		node := &FileNode{
			Name:    name,
			Path:    filepath.ToSlash(relPath),
			IsDir:   entry.IsDir(),
			Size:    info.Size(),
			ModTime: info.ModTime().Format(time.RFC3339),
		}

		if entry.IsDir() {
			node.Children = []*FileNode{}
			if err := w.walkDir(absPath, relPath, node); err != nil {
				return err
			}
		}

		parent.Children = append(parent.Children, node)
	}

	return nil
}

// ReadFile reads the full contents of a file
func (w *Workspace) ReadFile(rel string) (string, error) {
	abs, err := w.ResolvePath(rel)
	if err != nil {
		return "", err
	}
	data, err := os.ReadFile(abs)
	if err != nil {
		return "", err
	}
	return string(data), nil
}

// WriteFile writes data to a file inside the workspace
func (w *Workspace) WriteFile(rel string, content string) error {
	abs, err := w.ResolvePath(rel)
	if err != nil {
		return err
	}
	dir := filepath.Dir(abs)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	return os.WriteFile(abs, []byte(content), 0644)
}

// CreateItem creates a new file or directory
func (w *Workspace) CreateItem(rel string, isDir bool) error {
	abs, err := w.ResolvePath(rel)
	if err != nil {
		return err
	}
	if _, err := os.Stat(abs); err == nil {
		return fmt.Errorf("an item named %q already exists", filepath.Base(abs))
	}
	if isDir {
		return os.MkdirAll(abs, 0755)
	}
	dir := filepath.Dir(abs)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	f, err := os.OpenFile(abs, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644)
	if err != nil {
		return err
	}
	return f.Close()
}

// RenameItem moves or renames a file or directory inside the workspace,
// blocking collisions and self-descendant moves, and rewrites affected Markdown links.
func (w *Workspace) RenameItem(oldRel, newRel string) (*MoveResult, error) {
	oldAbs, err := w.ResolvePath(oldRel)
	if err != nil {
		return nil, err
	}
	newAbs, err := w.ResolvePath(newRel)
	if err != nil {
		return nil, err
	}

	if oldAbs == w.Root {
		return nil, fmt.Errorf("cannot move or rename workspace root")
	}

	oldNormRel, err := filepath.Rel(w.Root, oldAbs)
	if err != nil {
		return nil, err
	}
	newNormRel, err := filepath.Rel(w.Root, newAbs)
	if err != nil {
		return nil, err
	}
	oldSlash := filepath.ToSlash(oldNormRel)
	newSlash := filepath.ToSlash(newNormRel)

	oldInfo, err := os.Stat(oldAbs)
	if err != nil {
		return nil, err
	}

	if oldSlash == newSlash {
		return &MoveResult{
			OldPath:      oldSlash,
			NewPath:      newSlash,
			IsDir:        oldInfo.IsDir(),
			UpdatedFiles: []string{},
			UpdatedLinks: 0,
		}, nil
	}

	// Prevent moving a folder into itself or one of its descendants
	if oldInfo.IsDir() {
		relCheck, relErr := filepath.Rel(oldAbs, newAbs)
		if relErr == nil && (relCheck == "." || (relCheck != ".." && !strings.HasPrefix(relCheck, ".."+string(os.PathSeparator)))) {
			return nil, fmt.Errorf("cannot move folder %q into itself", oldSlash)
		}
	}

	// Block collisions with existing files or folders (allow case-only rename on case-insensitive FS)
	if newInfo, statErr := os.Stat(newAbs); statErr == nil {
		if !os.SameFile(oldInfo, newInfo) {
			return nil, fmt.Errorf("an item named %q already exists at the destination", filepath.Base(newAbs))
		}
	}

	if err := os.MkdirAll(filepath.Dir(newAbs), 0755); err != nil {
		return nil, err
	}

	if err := os.Rename(oldAbs, newAbs); err != nil {
		return nil, err
	}

	updatedFiles, updatedLinks, rewriteErr := w.rewriteLinksAfterMove(oldSlash, newSlash, oldInfo.IsDir())
	res := &MoveResult{
		OldPath:      oldSlash,
		NewPath:      newSlash,
		IsDir:        oldInfo.IsDir(),
		UpdatedFiles: updatedFiles,
		UpdatedLinks: updatedLinks,
	}
	if rewriteErr != nil {
		return res, rewriteErr
	}
	return res, nil
}

// DeleteItem moves a file or directory to the OS trash/recycle bin, falling back
// to an external user cache trash directory so deleted items are never committed to Git.
func (w *Workspace) DeleteItem(rel string) error {
	abs, err := w.ResolvePath(rel)
	if err != nil {
		return err
	}
	if abs == w.Root {
		return fmt.Errorf("cannot delete workspace root")
	}
	if _, err := os.Stat(abs); err != nil {
		return err
	}

	if err := moveToSystemTrash(abs); err == nil {
		return nil
	}

	// Fallback outside workspace first so deleted files are never picked up by `git add -A`
	if cacheDir, err := os.UserCacheDir(); err == nil && cacheDir != "" {
		extTrash := filepath.Join(cacheDir, "agy-md-editor", "trash")
		if mkErr := os.MkdirAll(extTrash, 0755); mkErr == nil {
			dest := filepath.Join(extTrash, fmt.Sprintf("%d_%s", time.Now().UnixNano(), filepath.Base(abs)))
			if mvErr := os.Rename(abs, dest); mvErr == nil {
				return nil
			}
		}
	}

	// Same-filesystem fallback if external cache dir is on another mount
	trashDir := filepath.Join(w.Root, ".trash")
	if err := os.MkdirAll(trashDir, 0755); err != nil {
		return err
	}
	dest := filepath.Join(trashDir, fmt.Sprintf("%d_%s", time.Now().UnixNano(), filepath.Base(abs)))
	return os.Rename(abs, dest)
}

// SaveImage saves uploaded image to assets/ and returns relative path
func (w *Workspace) SaveImage(filename string, r io.Reader) (string, error) {
	assetsDir := filepath.Join(w.Root, "assets")
	if err := os.MkdirAll(assetsDir, 0755); err != nil {
		return "", err
	}

	cleanName := filepath.Base(filename)
	ext := filepath.Ext(cleanName)
	if ext == "" {
		ext = ".png"
	}
	base := strings.TrimSuffix(cleanName, ext)
	if base == "" || base == "image" || strings.HasPrefix(base, "blob") {
		base = "image"
	}
	timestamp := time.Now().Format("20060102-150405")

	var out *os.File
	var uniqueName string
	for attempt := 0; attempt < 1000; attempt++ {
		if attempt == 0 {
			uniqueName = fmt.Sprintf("%s-%s%s", base, timestamp, ext)
		} else {
			uniqueName = fmt.Sprintf("%s-%s-%d%s", base, timestamp, attempt, ext)
		}
		destPath := filepath.Join(assetsDir, uniqueName)
		f, err := os.OpenFile(destPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644)
		if err == nil {
			out = f
			break
		}
		if !os.IsExist(err) {
			return "", err
		}
	}
	if out == nil {
		return "", fmt.Errorf("could not allocate unique image filename")
	}
	defer out.Close()

	if _, err := io.Copy(out, r); err != nil {
		return "", err
	}

	return filepath.ToSlash(filepath.Join("assets", uniqueName)), nil
}
