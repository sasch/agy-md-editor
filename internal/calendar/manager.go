package calendar

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	maxFeedBytes   = 50 * 1024 * 1024 // 50 MiB cap per .ics feed (large multi-year corporate calendars)
	defaultTimeout = 90 * time.Second // Google Workspace basic.ics can take 20-60s to generate headers
)

type cacheMeta struct {
	LastSynced   map[string]string `json:"lastSynced"`
	ETags        map[string]string `json:"etags,omitempty"`
	LastModified map[string]string `json:"lastModified,omitempty"`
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
	transport := &http.Transport{
		Proxy: http.ProxyFromEnvironment,
		DialContext: (&net.Dialer{
			Timeout:       15 * time.Second,
			KeepAlive:     30 * time.Second,
			FallbackDelay: 300 * time.Millisecond,
		}).DialContext,
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          10,
		IdleConnTimeout:       60 * time.Second,
		TLSHandshakeTimeout:   15 * time.Second,
		ResponseHeaderTimeout: 75 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,
	}

	return &Manager{
		cacheDir: cacheDir,
		httpClient: &http.Client{
			Timeout:   defaultTimeout,
			Transport: transport,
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

// sanitizeFetchError removes the full URL (which may contain private calendar tokens)
// from Go's *url.Error while keeping the host and actionable failure reason.
func sanitizeFetchError(err error, host string) error {
	if err == nil {
		return nil
	}
	var urlErr *url.Error
	inner := err
	if errors.As(err, &urlErr) && urlErr.Err != nil {
		inner = urlErr.Err
	}
	if errors.Is(inner, context.DeadlineExceeded) || (urlErr != nil && urlErr.Timeout()) {
		if host != "" {
			return fmt.Errorf("timed out waiting for %s (large calendars may take a moment; try syncing again)", host)
		}
		return fmt.Errorf("timed out waiting for calendar server")
	}
	if host != "" {
		return fmt.Errorf("could not reach %s: %v", host, inner)
	}
	return fmt.Errorf("could not reach calendar server: %v", inner)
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
	meta := cacheMeta{
		LastSynced:   map[string]string{},
		ETags:        map[string]string{},
		LastModified: map[string]string{},
	}
	data, err := os.ReadFile(m.metaFilePath())
	if err != nil {
		return meta
	}
	_ = json.Unmarshal(data, &meta)
	if meta.LastSynced == nil {
		meta.LastSynced = map[string]string{}
	}
	if meta.ETags == nil {
		meta.ETags = map[string]string{}
	}
	if meta.LastModified == nil {
		meta.LastModified = map[string]string{}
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

func (m *Manager) readCache(calendarID string) (icsData, lastSynced, etag, lastModified string, ok bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	data, err := os.ReadFile(m.cacheFilePath(calendarID))
	if err != nil {
		return "", "", "", "", false
	}
	meta := m.loadMetaLocked()
	return string(data), meta.LastSynced[calendarID], meta.ETags[calendarID], meta.LastModified[calendarID], true
}

func (m *Manager) writeCache(calendarID, icsData, syncedAt, etag, lastModified string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := os.MkdirAll(m.cacheDir, 0755); err != nil {
		return
	}
	_ = os.WriteFile(m.cacheFilePath(calendarID), []byte(icsData), 0600)
	meta := m.loadMetaLocked()
	meta.LastSynced[calendarID] = syncedAt
	if etag != "" {
		meta.ETags[calendarID] = etag
	}
	if lastModified != "" {
		meta.LastModified[calendarID] = lastModified
	}
	m.saveMetaLocked(meta)
}

func (m *Manager) touchCacheSyncTime(calendarID, syncedAt string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	meta := m.loadMetaLocked()
	meta.LastSynced[calendarID] = syncedAt
	m.saveMetaLocked(meta)
}

type fetchResponse struct {
	Data         string
	NotModified  bool
	ETag         string
	LastModified string
}

func (m *Manager) fetchRemoteConditional(ctx context.Context, rawURL, etag, lastModified string) (*fetchResponse, error) {
	normalized, err := NormalizeFeedURL(rawURL)
	if err != nil {
		return nil, err
	}
	parsedURL, _ := url.Parse(normalized)
	host := ""
	if parsedURL != nil {
		host = parsedURL.Host
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, normalized, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to build request: %w", err)
	}
	req.Header.Set("User-Agent", "AGY-MD-Editor/0.13 (+https://github.com/sasch/agy-md-editor)")
	req.Header.Set("Accept", "text/calendar, text/plain, */*")
	if etag != "" {
		req.Header.Set("If-None-Match", etag)
	}
	if lastModified != "" {
		req.Header.Set("If-Modified-Since", lastModified)
	}

	resp, err := m.httpClient.Do(req)
	if err != nil {
		return nil, sanitizeFetchError(err, host)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotModified {
		return &fetchResponse{
			NotModified:  true,
			ETag:         resp.Header.Get("ETag"),
			LastModified: resp.Header.Get("Last-Modified"),
		}, nil
	}

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("calendar server (%s) returned HTTP %d", host, resp.StatusCode)
	}

	limited := io.LimitReader(resp.Body, maxFeedBytes+1)
	body, err := io.ReadAll(limited)
	if err != nil {
		return nil, sanitizeFetchError(err, host)
	}
	if len(body) > maxFeedBytes {
		return nil, fmt.Errorf("calendar feed exceeds 50 MB limit")
	}
	text := string(body)
	if !strings.Contains(strings.ToUpper(text), "BEGIN:VCALENDAR") {
		return nil, fmt.Errorf("response from %s does not look like a valid iCal (.ics) feed", host)
	}
	return &fetchResponse{
		Data:         text,
		ETag:         resp.Header.Get("ETag"),
		LastModified: resp.Header.Get("Last-Modified"),
	}, nil
}

// FetchRemoteICS downloads an iCal feed over HTTP/HTTPS with a size cap.
func (m *Manager) FetchRemoteICS(ctx context.Context, rawURL string) (string, error) {
	res, err := m.fetchRemoteConditional(ctx, rawURL, "", "")
	if err != nil {
		return "", err
	}
	return res.Data, nil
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
	cachedData, cachedSyncedAt, cachedETag, cachedLastMod, hasCache := m.readCache(src.ID)
	if !fetchNetwork {
		if !hasCache {
			return out
		}
		events, err := ParseICS(cachedData, src, rangeStart, rangeEnd, m.displayLoc)
		if err != nil {
			out.status.Error = fmt.Sprintf("Cached parse error: %v", err)
			return out
		}
		out.events = events
		out.status.EventCount = len(events)
		out.status.LastSynced = cachedSyncedAt
		out.status.FromCache = true
		return out
	}

	var condETag, condLastMod string
	if hasCache {
		condETag = cachedETag
		condLastMod = cachedLastMod
	}

	resp, fetchErr := m.fetchRemoteConditional(ctx, src.Location, condETag, condLastMod)
	if fetchErr != nil {
		out.status.Error = fetchErr.Error()
		// Fall back to disk cache when offline or server fails
		if hasCache {
			if events, err := ParseICS(cachedData, src, rangeStart, rangeEnd, m.displayLoc); err == nil {
				out.events = events
				out.status.EventCount = len(events)
				out.status.LastSynced = cachedSyncedAt
				out.status.FromCache = true
			}
		}
		return out
	}

	syncedAt := time.Now().Format(time.RFC3339)
	icsData := resp.Data
	if resp.NotModified && hasCache {
		icsData = cachedData
		m.touchCacheSyncTime(src.ID, syncedAt)
	} else {
		m.writeCache(src.ID, icsData, syncedAt, resp.ETag, resp.LastModified)
	}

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
