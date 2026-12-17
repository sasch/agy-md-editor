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
	ws         *workspace.Workspace
	fsw        *fsnotify.Watcher
	events     chan WatchEvent
	closeCh    chan struct{}
	closeOnce  sync.Once
	mu         sync.Mutex
	closed     bool
	lastTree   map[string]time.Time
	fileTimers map[string]*time.Timer
}

func New(ws *workspace.Workspace) (*Watcher, error) {
	fsw, err := fsnotify.NewWatcher()
	if err != nil {
		return nil, err
	}

	w := &Watcher{
		ws:         ws,
		fsw:        fsw,
		events:     make(chan WatchEvent, 100),
		closeCh:    make(chan struct{}),
		lastTree:   make(map[string]time.Time),
		fileTimers: make(map[string]*time.Timer),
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
		w.mu.Lock()
		w.closed = true
		for k, timer := range w.fileTimers {
			timer.Stop()
			delete(w.fileTimers, k)
		}
		w.mu.Unlock()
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

// scheduleFileChanged emits a trailing-edge debounced FileChanged event so multi-chunk writes
// and atomic temp-file renames settle on disk before the frontend reads the file.
func (w *Watcher) scheduleFileChanged(relSlash string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.closed {
		return
	}
	if existing, ok := w.fileTimers[relSlash]; ok {
		existing.Stop()
	}
	w.fileTimers[relSlash] = time.AfterFunc(150*time.Millisecond, func() {
		w.mu.Lock()
		if w.closed {
			w.mu.Unlock()
			return
		}
		delete(w.fileTimers, relSlash)
		w.mu.Unlock()

		// Confirm the file still exists and is a regular file before notifying
		absPath := filepath.Join(w.ws.Root, filepath.FromSlash(relSlash))
		fi, err := os.Stat(absPath)
		if err != nil || fi.IsDir() {
			return
		}

		select {
		case <-w.closeCh:
		case w.events <- WatchEvent{Type: FileChanged, Path: relSlash}:
		default:
		}
	})
}

func (w *Watcher) loop() {
	defer func() {
		// Stop any pending timers before closing the events channel so no timer goroutine sends on closed channel
		w.mu.Lock()
		w.closed = true
		for k, timer := range w.fileTimers {
			timer.Stop()
			delete(w.fileTimers, k)
		}
		w.mu.Unlock()
		close(w.events)
	}()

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

			isTreeEvt := evt.Has(fsnotify.Create) || evt.Has(fsnotify.Remove) || evt.Has(fsnotify.Rename)
			isFileEvt := evt.Has(fsnotify.Write) || evt.Has(fsnotify.Create) || evt.Has(fsnotify.Rename)

			now := time.Now()
			emitTree := false

			if isTreeEvt {
				w.mu.Lock()
				if len(w.lastTree) > 1000 {
					for k, ts := range w.lastTree {
						if now.Sub(ts) > time.Second {
							delete(w.lastTree, k)
						}
					}
				}
				if last, ok := w.lastTree[relSlash]; !ok || now.Sub(last) >= 150*time.Millisecond {
					w.lastTree[relSlash] = now
					emitTree = true
				}
				w.mu.Unlock()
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

			if isFileEvt {
				w.scheduleFileChanged(relSlash)
			}
		}
	}
}
