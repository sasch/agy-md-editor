package watcher

import (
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
