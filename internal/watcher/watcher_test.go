package watcher

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/sasch/agy-md-editor/internal/workspace"
)

func TestWatcherCloseClosesEventsChannel(t *testing.T) {
	ws, err := workspace.New(t.TempDir())
	if err != nil {
		t.Fatalf("workspace.New: %v", err)
	}
	wt, err := New(ws)
	if err != nil {
		t.Fatalf("watcher.New: %v", err)
	}

	done := make(chan struct{})
	go func() {
		for range wt.Events() {
		}
		close(done)
	}()

	// Calling Close twice must not panic and must terminate the consumer goroutine
	if err := wt.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
	_ = wt.Close()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatalf("watchEvents consumer goroutine leaked after watcher.Close()")
	}
}

func TestWatcherWatchesHiddenRootAndDoesNotDropImmediateWrite(t *testing.T) {
	hiddenRoot := filepath.Join(t.TempDir(), ".vault")
	if err := os.MkdirAll(hiddenRoot, 0755); err != nil {
		t.Fatal(err)
	}
	ws, err := workspace.New(hiddenRoot)
	if err != nil {
		t.Fatalf("workspace.New: %v", err)
	}
	wt, err := New(ws)
	if err != nil {
		t.Fatalf("watcher.New: %v", err)
	}
	defer wt.Close()

	target := filepath.Join(hiddenRoot, "note.md")
	if err := os.WriteFile(target, []byte("initial"), 0644); err != nil {
		t.Fatal(err)
	}

	gotTree := false
	gotFile := false
	deadline := time.After(2 * time.Second)
	for !(gotTree && gotFile) {
		select {
		case evt := <-wt.Events():
			if evt.Type == TreeChanged {
				gotTree = true
			}
			if evt.Type == FileChanged && evt.Path == "note.md" {
				gotFile = true
			}
		case <-deadline:
			t.Fatalf("expected TreeChanged and FileChanged for note.md inside hidden root (gotTree=%v, gotFile=%v)", gotTree, gotFile)
		}
	}
}

func TestWatcherDetectsAtomicTempRenameOverwrite(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(dir, "doc.md")
	if err := os.WriteFile(target, []byte("v1"), 0644); err != nil {
		t.Fatal(err)
	}

	ws, err := workspace.New(dir)
	if err != nil {
		t.Fatalf("workspace.New: %v", err)
	}
	wt, err := New(ws)
	if err != nil {
		t.Fatalf("watcher.New: %v", err)
	}
	defer wt.Close()

	// Simulate an AI tool writing to a hidden temp file and atomically renaming over doc.md
	tmpFile := filepath.Join(dir, ".doc.md.tmp")
	if err := os.WriteFile(tmpFile, []byte("v2 from AI"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(tmpFile, target); err != nil {
		t.Fatal(err)
	}

	deadline := time.After(2 * time.Second)
	for {
		select {
		case evt := <-wt.Events():
			if evt.Type == FileChanged && evt.Path == "doc.md" {
				data, err := os.ReadFile(target)
				if err != nil || string(data) != "v2 from AI" {
					t.Fatalf("expected settled v2 content, got %q (%v)", string(data), err)
				}
				return
			}
		case <-deadline:
			t.Fatalf("expected FileChanged for doc.md after atomic rename overwrite")
		}
	}
}
