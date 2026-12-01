package watcher

import (
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"
	"github.com/sasch/agy-md-editor/internal/workspace"
)

type EventType string

const (
	FileChanged EventType = "file_changed"
	TreeChanged EventType = "tree_changed"
)

type WatchEvent struct {
	Type EventType `json:"type"`
	Path string    `json:"path,omitempty"`
}

type Watcher struct {
	ws        *workspace.Workspace
	fsw       *fsnotify.Watcher
	events    chan WatchEvent
	closeCh   chan struct{}
	closeOnce sync.Once
	mu        sync.Mutex
	lastMap   map[string]time.Time
}

func New(ws *workspace.Workspace) (*Watcher, error) {
	fsw, err := fsnotify.NewWatcher()
	if err != nil {
		return nil, err
	}

	w := &Watcher{
		ws:      ws,
		fsw:     fsw,
		events:  make(chan WatchEvent, 100),
		closeCh: make(chan struct{}),
		lastMap: make(map[string]time.Time),
	}

	if err := w.watchRecursive(ws.Root); err != nil {
		fsw.Close()
		return nil, err
	}

	go w.loop()

	return w, nil
}

func (w *Watcher) Events() <-chan WatchEvent {
	return w.events
}

func (w *Watcher) Close() error {
	var err error
	w.closeOnce.Do(func() {
		close(w.closeCh)
		err = w.fsw.Close()
	})
	return err
}

func (w *Watcher) watchRecursive(root string) error {
	return filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		name := d.Name()
		if strings.HasPrefix(name, ".") || name == "node_modules" || name == "dist" || name == "vendor" {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if d.IsDir() {
			return w.fsw.Add(path)
		}
		return nil
	})
}

func (w *Watcher) loop() {
	defer close(w.events)
	for {
		select {
		case <-w.closeCh:
			return
		case err, ok := <-w.fsw.Errors:
			if !ok {
				return
			}
			log.Printf("[watcher error]: %v", err)
		case evt, ok := <-w.fsw.Events:
			if !ok {
				return
			}

			// Ignore temporary or internal files
			name := filepath.Base(evt.Name)
			if strings.HasPrefix(name, ".") || strings.HasSuffix(name, "~") || strings.HasSuffix(name, ".swp") {
				continue
			}

			rel, err := filepath.Rel(w.ws.Root, evt.Name)
			if err != nil {
				continue
			}
			relSlash := filepath.ToSlash(rel)

			// Debounce events for 150ms
			w.mu.Lock()
			last, exists := w.lastMap[relSlash]
			now := time.Now()
			if exists && now.Sub(last) < 150*time.Millisecond {
				w.mu.Unlock()
				continue
			}
			w.lastMap[relSlash] = now
			w.mu.Unlock()

			// Check if new directory was created
			if evt.Has(fsnotify.Create) {
				if fi, err := os.Stat(evt.Name); err == nil && fi.IsDir() {
					_ = w.watchRecursive(evt.Name)
					select {
					case w.events <- WatchEvent{Type: TreeChanged}:
					default:
					}
					continue
				}
			}

			if evt.Has(fsnotify.Create) || evt.Has(fsnotify.Remove) || evt.Has(fsnotify.Rename) {
				select {
				case w.events <- WatchEvent{Type: TreeChanged}:
				default:
				}
			}

			if evt.Has(fsnotify.Write) || evt.Has(fsnotify.Create) {
				select {
				case w.events <- WatchEvent{Type: FileChanged, Path: relSlash}:
				default:
				}
			}
		}
	}
}
