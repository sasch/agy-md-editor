package calendar

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	maxFeedBytes   = 20 * 1024 * 1024 // 20 MiB cap per .ics feed
	defaultTimeout = 15 * time.Second
)

type cacheMeta struct {
	LastSynced map[string]string `json:"lastSynced"`
}

// Manager fetches, caches, and parses configured iCal feeds.
type Manager struct {
	cacheDir   string
	httpClient *http.Client
	displayLoc *time.Location
	mu         sync.Mutex
}

// NewManager creates a Manager storing disk cache in the OS user config directory.
func NewManager() *Manager {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = "."
	}
	return NewManagerWithDir(filepath.Join(cfgDir, "agy-md-editor", "calendar-cache"))
}

// NewManagerWithDir creates a Manager with a custom cache directory (useful for tests).
func NewManagerWithDir(cacheDir string) *Manager {
	return &Manager{
		cacheDir: cacheDir,
		httpClient: &http.Client{
			Timeout: defaultTimeout,
		},
		displayLoc: time.Local,
	}
}

// NormalizeFeedURL converts webcal:// and webcals:// links to https:// and validates the scheme.
func NormalizeFeedURL(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", fmt.Errorf("calendar URL cannot be empty")
	}
	lower := strings.ToLower(trimmed)
	if strings.HasPrefix(lower, "webcals://") {
		trimmed = "https://" + trimmed[len("webcals://"):]
	} else if strings.HasPrefix(lower, "webcal://") {
		trimmed = "https://" + trimmed[len("webcal://"):]
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return "", fmt.Errorf("invalid calendar URL: %w", err)
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return "", fmt.Errorf("unsupported URL scheme %q (expected http, https, or webcal)", u.Scheme)
	}
	if u.Host == "" {
		return "", fmt.Errorf("calendar URL is missing a host")
	}
	return u.String(), nil
}

func expandHome(raw string) string {
	clean := strings.TrimSpace(raw)
	if clean == "~" || strings.HasPrefix(clean, "~/") || strings.HasPrefix(clean, `~\`) {
		if home, err := os.UserHomeDir(); err == nil {
			if clean == "~" {
				return home
			}
			return filepath.Join(home, clean[2:])
		}
	}
	return clean
}

func (m *Manager) cacheFilePath(calendarID string) string {
	sum := sha256.Sum256([]byte(calendarID))
	return filepath.Join(m.cacheDir, hex.EncodeToString(sum[:16])+".ics")
}

func (m *Manager) metaFilePath() string {
	return filepath.Join(m.cacheDir, "meta.json")
}

func (m *Manager) loadMetaLocked() cacheMeta {
	meta := cacheMeta{LastSynced: map[string]string{}}
	data, err := os.ReadFile(m.metaFilePath())
	if err != nil {
		return meta
	}
	_ = json.Unmarshal(data, &meta)
	if meta.LastSynced == nil {
		meta.LastSynced = map[string]string{}
	}
	return meta
}

func (m *Manager) saveMetaLocked(meta cacheMeta) {
	if err := os.MkdirAll(m.cacheDir, 0755); err != nil {
		return
	}
	data, err := json.MarshalIndent(meta, "", "  ")
	if err != nil {
		return
	}
	_ = os.WriteFile(m.metaFilePath(), data, 0600)
}

func (m *Manager) readCache(calendarID string) (string, string, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	data, err := os.ReadFile(m.cacheFilePath(calendarID))
	if err != nil {
		return "", "", false
	}
	meta := m.loadMetaLocked()
	return string(data), meta.LastSynced[calendarID], true
}

func (m *Manager) writeCache(calendarID string, icsData string, syncedAt string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := os.MkdirAll(m.cacheDir, 0755); err != nil {
		return
	}
	_ = os.WriteFile(m.cacheFilePath(calendarID), []byte(icsData), 0600)
	meta := m.loadMetaLocked()
	meta.LastSynced[calendarID] = syncedAt
	m.saveMetaLocked(meta)
}

// FetchRemoteICS downloads an iCal feed over HTTP/HTTPS with a size cap.
func (m *Manager) FetchRemoteICS(ctx context.Context, rawURL string) (string, error) {
	normalized, err := NormalizeFeedURL(rawURL)
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, normalized, nil)
	if err != nil {
		return "", fmt.Errorf("failed to build request: %w", err)
	}
	req.Header.Set("User-Agent", "AGY-MD-Editor/0.13 (+https://github.com/sasch/agy-md-editor)")
	req.Header.Set("Accept", "text/calendar, text/plain, */*")

	resp, err := m.httpClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("failed to reach calendar feed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("calendar server returned HTTP %d", resp.StatusCode)
	}

	limited := io.LimitReader(resp.Body, maxFeedBytes+1)
	body, err := io.ReadAll(limited)
	if err != nil {
		return "", fmt.Errorf("failed reading calendar response: %w", err)
	}
	if len(body) > maxFeedBytes {
		return "", fmt.Errorf("calendar feed exceeds 20 MB limit")
	}
	text := string(body)
	if !strings.Contains(strings.ToUpper(text), "BEGIN:VCALENDAR") {
		return "", fmt.Errorf("response does not look like a valid iCal (.ics) feed")
	}
	return text, nil
}

// LoadCached returns events immediately from disk cache (for remote URLs) and local .ics files
// without performing any network calls.
func (m *Manager) LoadCached(sources []Source, rangeStart, rangeEnd time.Time) *SyncResult {
	return m.collect(context.Background(), sources, rangeStart, rangeEnd, false)
}

// Sync fetches all enabled remote feeds and reads local .ics files, updating disk cache
// and falling back to cached data if a remote feed is unreachable.
func (m *Manager) Sync(ctx context.Context, sources []Source, rangeStart, rangeEnd time.Time) *SyncResult {
	return m.collect(ctx, sources, rangeStart, rangeEnd, true)
}

func (m *Manager) collect(ctx context.Context, sources []Source, rangeStart, rangeEnd time.Time, fetchNetwork bool) *SyncResult {
	type feedOutput struct {
		events []CalendarEvent
		status FeedStatus
	}

	outputs := make([]feedOutput, len(sources))
	var wg sync.WaitGroup

	for i, src := range sources {
		if !src.Enabled {
			outputs[i] = feedOutput{
				status: FeedStatus{CalendarID: src.ID},
			}
			continue
		}

		wg.Add(1)
		go func(idx int, s Source) {
			defer wg.Done()
			outputs[idx] = m.syncOne(ctx, s, rangeStart, rangeEnd, fetchNetwork)
		}(i, src)
	}
	wg.Wait()

	allEvents := make([]CalendarEvent, 0)
	statuses := make([]FeedStatus, 0, len(sources))
	for _, out := range outputs {
		allEvents = append(allEvents, out.events...)
		statuses = append(statuses, out.status)
	}
	sortEvents(allEvents)

	return &SyncResult{
		Events:   allEvents,
		Statuses: statuses,
		SyncedAt: time.Now().Format(time.RFC3339),
	}
}

func (m *Manager) syncOne(ctx context.Context, src Source, rangeStart, rangeEnd time.Time, fetchNetwork bool) struct {
	events []CalendarEvent
	status FeedStatus
} {
	out := struct {
		events []CalendarEvent
		status FeedStatus
	}{
		status: FeedStatus{CalendarID: src.ID},
	}

	kind := strings.ToLower(strings.TrimSpace(src.Kind))
	if kind == "file" {
		path := expandHome(src.Location)
		data, err := os.ReadFile(path)
		if err != nil {
			out.status.Error = fmt.Sprintf("Could not read local file: %v", err)
			return out
		}
		events, err := ParseICS(string(data), src, rangeStart, rangeEnd, m.displayLoc)
		if err != nil {
			out.status.Error = fmt.Sprintf("Parse error: %v", err)
			return out
		}
		out.events = events
		out.status.EventCount = len(events)
		out.status.LastSynced = time.Now().Format(time.RFC3339)
		return out
	}

	// Remote URL feed
	if !fetchNetwork {
		cached, lastSynced, ok := m.readCache(src.ID)
		if !ok {
			return out
		}
		events, err := ParseICS(cached, src, rangeStart, rangeEnd, m.displayLoc)
		if err != nil {
			out.status.Error = fmt.Sprintf("Cached parse error: %v", err)
			return out
		}
		out.events = events
		out.status.EventCount = len(events)
		out.status.LastSynced = lastSynced
		out.status.FromCache = true
		return out
	}

	icsData, fetchErr := m.FetchRemoteICS(ctx, src.Location)
	if fetchErr != nil {
		out.status.Error = fetchErr.Error()
		// Fall back to disk cache when offline or server fails
		if cached, lastSynced, ok := m.readCache(src.ID); ok {
			if events, err := ParseICS(cached, src, rangeStart, rangeEnd, m.displayLoc); err == nil {
				out.events = events
				out.status.EventCount = len(events)
				out.status.LastSynced = lastSynced
				out.status.FromCache = true
			}
		}
		return out
	}

	syncedAt := time.Now().Format(time.RFC3339)
	m.writeCache(src.ID, icsData, syncedAt)

	events, err := ParseICS(icsData, src, rangeStart, rangeEnd, m.displayLoc)
	if err != nil {
		out.status.Error = fmt.Sprintf("Parse error: %v", err)
		return out
	}
	out.events = events
	out.status.EventCount = len(events)
	out.status.LastSynced = syncedAt
	return out
}
