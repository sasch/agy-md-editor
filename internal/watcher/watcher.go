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
		if path != root {
			if strings.HasPrefix(name, ".") || name == "node_modules" || name == "dist" || name == "vendor" {
				if d.IsDir() {
					return filepath.SkipDir
				}
				return nil
			}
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

			// Debounce events per event category (tree vs write) for 150ms so a Write
			// immediately following a Create is never dropped.
			isTreeEvt := evt.Has(fsnotify.Create) || evt.Has(fsnotify.Remove) || evt.Has(fsnotify.Rename)
			isWriteEvt := evt.Has(fsnotify.Write)

			now := time.Now()
			emitTree := false
			emitFile := false

			w.mu.Lock()
			if len(w.lastMap) > 1000 {
				for k, ts := range w.lastMap {
					if now.Sub(ts) > time.Second {
						delete(w.lastMap, k)
					}
				}
			}
			if isTreeEvt {
				key := "tree:" + relSlash
				if last, ok := w.lastMap[key]; !ok || now.Sub(last) >= 150*time.Millisecond {
					w.lastMap[key] = now
					emitTree = true
				}
			}
			if isWriteEvt || evt.Has(fsnotify.Create) {
				key := "write:" + relSlash
				// Allow Write through even right after Create by keying Write separately from Create
				if isWriteEvt {
					if last, ok := w.lastMap[key]; !ok || now.Sub(last) >= 150*time.Millisecond {
						w.lastMap[key] = now
						emitFile = true
					}
				} else if emitTree {
					emitFile = true
				}
			}
			w.mu.Unlock()

			if !emitTree && !emitFile {
				continue
			}

			// Check if new directory was created
			if evt.Has(fsnotify.Create) {
				if fi, err := os.Stat(evt.Name); err == nil && fi.IsDir() {
					_ = w.watchRecursive(evt.Name)
					if emitTree {
						select {
						case w.events <- WatchEvent{Type: TreeChanged}:
						default:
						}
					}
					continue
				}
			}

			if emitTree {
				select {
				case w.events <- WatchEvent{Type: TreeChanged}:
				default:
				}
			}

			if emitFile {
				select {
				case w.events <- WatchEvent{Type: FileChanged, Path: relSlash}:
				default:
				}
			}
		}
	}
}
