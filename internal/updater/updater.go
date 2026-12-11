package updater

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

const (
	AppVersion       = "0.11.2"
	GitHubRepo       = "sasch/agy-md-editor"
	LatestReleaseAPI = "https://api.github.com/repos/" + GitHubRepo + "/releases/latest"
	LatestReleaseWeb = "https://github.com/" + GitHubRepo + "/releases/latest"
	AllowedPrefix    = "https://github.com/" + GitHubRepo + "/releases/download/"
)

// UpdateInfo describes the result of checking GitHub Releases for a newer version.
type UpdateInfo struct {
	CurrentVersion  string `json:"currentVersion"`
	LatestVersion   string `json:"latestVersion"`
	UpdateAvailable bool   `json:"updateAvailable"`
	ReleaseNotes    string `json:"releaseNotes"`
	ReleaseURL      string `json:"releaseUrl"`
	DownloadURL     string `json:"downloadUrl"`
	AssetName       string `json:"assetName"`
	AssetSize       int64  `json:"assetSize"`
}

type githubRelease struct {
	TagName string `json:"tag_name"`
	Body    string `json:"body"`
	HTMLURL string `json:"html_url"`
	Assets  []struct {
		Name               string `json:"name"`
		BrowserDownloadURL string `json:"browser_download_url"`
		Size               int64  `json:"size"`
	} `json:"assets"`
}

// CleanupOldBinary removes any leftover .old executable left behind after a Windows self-update.
func CleanupOldBinary() {
	exePath, err := os.Executable()
	if err != nil {
		return
	}
	if resolved, err := filepath.EvalSymlinks(exePath); err == nil {
		exePath = resolved
	}
	oldPath := exePath + ".old"
	if _, err := os.Stat(oldPath); err == nil {
		_ = os.Remove(oldPath)
	}
}

func expectedAssetName() string {
	if runtime.GOOS == "windows" {
		return "agy-md-editor.exe"
	}
	return "agy-md-editor"
}

// CheckForUpdate queries GitHub's latest release API and compares versions.
// If api.github.com fails (for example HTTP 403/429 due to shared corporate IP rate limits
// or proxy policies), it falls back to github.com's /releases/latest web redirect.
func CheckForUpdate() (*UpdateInfo, error) {
	client := &http.Client{Timeout: 10 * time.Second}
	return checkForUpdateWithEndpoints(
		client,
		LatestReleaseAPI,
		LatestReleaseWeb,
		AllowedPrefix,
		AppVersion,
		expectedAssetName(),
	)
}

func checkForUpdateWithEndpoints(
	client *http.Client,
	apiURL, webLatestURL, downloadPrefix, currentVersion, expectedAsset string,
) (*UpdateInfo, error) {
	info, apiErr := checkViaGitHubAPI(client, apiURL, currentVersion, expectedAsset)
	if apiErr == nil {
		return info, nil
	}

	fallbackInfo, webErr := checkViaWebLatest(client, webLatestURL, downloadPrefix, currentVersion, expectedAsset)
	if webErr == nil {
		return fallbackInfo, nil
	}

	return nil, fmt.Errorf("%v (web fallback also failed: %v)", apiErr, webErr)
}

func checkViaGitHubAPI(client *http.Client, apiURL, currentVersion, expectedAsset string) (*UpdateInfo, error) {
	req, err := http.NewRequest("GET", apiURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "agy-md-editor/"+currentVersion)
	req.Header.Set("Accept", "application/vnd.github+json")

	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("could not reach GitHub: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GitHub API returned status %d", resp.StatusCode)
	}

	var rel githubRelease
	if err := json.NewDecoder(resp.Body).Decode(&rel); err != nil {
		return nil, fmt.Errorf("failed to decode release response: %w", err)
	}

	latest := strings.TrimPrefix(strings.TrimSpace(rel.TagName), "v")

	var downloadURL string
	var assetName string
	var assetSize int64
	for _, a := range rel.Assets {
		if a.Name == expectedAsset {
			downloadURL = a.BrowserDownloadURL
			assetName = a.Name
			assetSize = a.Size
			break
		}
	}

	return &UpdateInfo{
		CurrentVersion:  currentVersion,
		LatestVersion:   latest,
		UpdateAvailable: isNewerVersion(latest, currentVersion),
		ReleaseNotes:    rel.Body,
		ReleaseURL:      rel.HTMLURL,
		DownloadURL:     downloadURL,
		AssetName:       assetName,
		AssetSize:       assetSize,
	}, nil
}

// checkViaWebLatest resolves the latest release tag via github.com/<repo>/releases/latest,
// avoiding api.github.com's unauthenticated IP rate limit on corporate networks.
func checkViaWebLatest(
	baseClient *http.Client,
	webLatestURL, downloadPrefix, currentVersion, expectedAsset string,
) (*UpdateInfo, error) {
	noTagRedirectClient := &http.Client{
		Transport: baseClient.Transport,
		Timeout:   baseClient.Timeout,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if strings.Contains(req.URL.Path, "/releases/tag/") || len(via) >= 5 {
				return http.ErrUseLastResponse
			}
			return nil
		},
	}

	req, err := http.NewRequest("GET", webLatestURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "agy-md-editor/"+currentVersion)
	req.Header.Set("Accept", "application/json")

	resp, err := noTagRedirectClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("could not reach GitHub web releases: %w", err)
	}
	defer resp.Body.Close()

	var tag string
	var releaseURL string

	// Standard path: HTTP 302 redirect to /<owner>/<repo>/releases/tag/<tag>
	if resp.StatusCode >= 300 && resp.StatusCode < 400 {
		if loc := resp.Header.Get("Location"); loc != "" {
			if parsedLoc, parseErr := resp.Request.URL.Parse(loc); parseErr == nil {
				releaseURL = parsedLoc.String()
				tag = extractTagFromReleasePath(parsedLoc.Path)
			}
		}
	}

	// Fallback if a proxy followed the redirect transparently and returned 200 OK
	if tag == "" && resp.StatusCode == http.StatusOK {
		if resp.Request != nil && resp.Request.URL != nil {
			tag = extractTagFromReleasePath(resp.Request.URL.Path)
			if tag != "" {
				releaseURL = resp.Request.URL.String()
			}
		}
		if tag == "" {
			var webJSON struct {
				TagName string `json:"tag_name"`
			}
			if err := json.NewDecoder(io.LimitReader(resp.Body, 64*1024)).Decode(&webJSON); err == nil {
				tag = strings.TrimSpace(webJSON.TagName)
			}
		}
	}

	if !isSafeReleaseTag(tag) {
		return nil, fmt.Errorf("unexpected response from GitHub web releases (status %d)", resp.StatusCode)
	}

	if releaseURL == "" {
		releaseURL = "https://github.com/" + GitHubRepo + "/releases/tag/" + tag
	}

	latest := strings.TrimPrefix(tag, "v")
	candidateURL := downloadPrefix + tag + "/" + expectedAsset

	downloadURL, assetName, assetSize := probeReleaseAsset(baseClient, candidateURL, expectedAsset, currentVersion)

	return &UpdateInfo{
		CurrentVersion:  currentVersion,
		LatestVersion:   latest,
		UpdateAvailable: isNewerVersion(latest, currentVersion),
		ReleaseNotes:    "",
		ReleaseURL:      releaseURL,
		DownloadURL:     downloadURL,
		AssetName:       assetName,
		AssetSize:       assetSize,
	}, nil
}

func extractTagFromReleasePath(path string) string {
	const marker = "/releases/tag/"
	idx := strings.Index(path, marker)
	if idx == -1 {
		return ""
	}
	rest := path[idx+len(marker):]
	if slash := strings.Index(rest, "/"); slash != -1 {
		rest = rest[:slash]
	}
	if unescaped, err := url.PathUnescape(rest); err == nil {
		rest = unescaped
	}
	return strings.TrimSpace(rest)
}

func isSafeReleaseTag(tag string) bool {
	if tag == "" || strings.Contains(tag, "..") || strings.ContainsAny(tag, "/\\ \t\r\n?#") {
		return false
	}
	return true
}

func probeReleaseAsset(client *http.Client, candidateURL, expectedAsset, currentVersion string) (string, string, int64) {
	req, err := http.NewRequest("HEAD", candidateURL, nil)
	if err != nil {
		return "", "", 0
	}
	req.Header.Set("User-Agent", "agy-md-editor/"+currentVersion)

	resp, err := client.Do(req)
	if err != nil {
		return "", "", 0
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusOK {
		size := resp.ContentLength
		if size < 0 {
			size = 0
		}
		return candidateURL, expectedAsset, size
	}

	// Some proxies disallow HEAD on release assets even though GET works.
	if resp.StatusCode == http.StatusMethodNotAllowed {
		return candidateURL, expectedAsset, 0
	}

	return "", "", 0
}

// validateDownloadURL ensures the update URL strictly points to a release asset
// under GitHubRepo without path traversal, userinfo, query, or scheme tricks.
func validateDownloadURL(rawURL string) error {
	if !strings.HasPrefix(rawURL, AllowedPrefix) {
		return fmt.Errorf("untrusted update download URL")
	}
	u, err := url.Parse(rawURL)
	if err != nil {
		return fmt.Errorf("invalid update download URL: %w", err)
	}
	if u.Scheme != "https" || !strings.EqualFold(u.Host, "github.com") || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return fmt.Errorf("untrusted update download URL")
	}
	if strings.Contains(u.Path, "..") || strings.Contains(u.RawPath, "..") {
		return fmt.Errorf("untrusted update download URL")
	}
	expectedPathPrefix := "/" + GitHubRepo + "/releases/download/"
	cleaned := path.Clean(u.Path)
	if !strings.HasPrefix(cleaned, expectedPathPrefix) {
		return fmt.Errorf("untrusted update download URL")
	}
	rest := strings.TrimPrefix(cleaned, expectedPathPrefix)
	parts := strings.Split(rest, "/")
	if len(parts) != 2 || !isSafeReleaseTag(parts[0]) || parts[1] == "" {
		return fmt.Errorf("untrusted update download URL")
	}
	return nil
}

func isAllowedDownloadHost(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	if h == "github.com" || h == "objects.githubusercontent.com" || h == "release-assets.githubusercontent.com" {
		return true
	}
	return strings.HasSuffix(h, ".githubusercontent.com")
}

// DownloadAndInstall streams the new binary from GitHub and safely replaces the running executable.
// Returns the path of the updated executable so the caller can relaunch it.
func DownloadAndInstall(downloadURL string, onProgress func(percent int, downloaded, total int64)) (string, error) {
	if err := validateDownloadURL(downloadURL); err != nil {
		return "", err
	}

	exePath, err := os.Executable()
	if err != nil {
		return "", fmt.Errorf("cannot locate running executable: %w", err)
	}
	if resolved, err := filepath.EvalSymlinks(exePath); err == nil {
		exePath = resolved
	}

	client := &http.Client{
		Timeout: 5 * time.Minute,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 5 {
				return fmt.Errorf("too many redirects during update download")
			}
			if req.URL.Scheme != "https" || !isAllowedDownloadHost(req.URL.Hostname()) {
				return fmt.Errorf("untrusted redirect target during update download: %s", req.URL.Host)
			}
			return nil
		},
	}
	req, err := http.NewRequest("GET", downloadURL, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "agy-md-editor/"+AppVersion)

	resp, err := client.Do(req)
	if err != nil {
		return "", fmt.Errorf("download failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("download failed with status %d", resp.StatusCode)
	}

	tmpPath := exePath + ".tmp"
	out, err := os.OpenFile(tmpPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0755)
	if err != nil {
		return "", fmt.Errorf("cannot write update file (check folder permissions): %w", err)
	}

	total := resp.ContentLength
	var downloaded int64
	hasher := sha256.New()
	buf := make([]byte, 32*1024)
	lastPercent := -1

	for {
		n, readErr := resp.Body.Read(buf)
		if n > 0 {
			if _, wErr := out.Write(buf[:n]); wErr != nil {
				out.Close()
				_ = os.Remove(tmpPath)
				return "", fmt.Errorf("write error during download: %w", wErr)
			}
			_, _ = hasher.Write(buf[:n])
			downloaded += int64(n)
			if total > 0 && onProgress != nil {
				pct := int((downloaded * 100) / total)
				if pct != lastPercent {
					lastPercent = pct
					onProgress(pct, downloaded, total)
				}
			}
		}
		if readErr == io.EOF {
			break
		}
		if readErr != nil {
			out.Close()
			_ = os.Remove(tmpPath)
			return "", fmt.Errorf("download interrupted: %w", readErr)
		}
	}

	if err := out.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return "", err
	}

	// Verify SHA-256 against sibling checksums.txt when published with the release
	actualSHA := hex.EncodeToString(hasher.Sum(nil))
	if err := verifyReleaseChecksum(client, downloadURL, actualSHA); err != nil {
		_ = os.Remove(tmpPath)
		return "", err
	}

	if err := os.Chmod(tmpPath, 0755); err != nil {
		// Non-fatal on Windows
		_ = err
	}

	if onProgress != nil {
		onProgress(100, downloaded, total)
	}

	// Atomically swap binary into place
	if runtime.GOOS == "windows" {
		oldPath := exePath + ".old"
		_ = os.Remove(oldPath)
		if err := os.Rename(exePath, oldPath); err != nil {
			_ = os.Remove(tmpPath)
			return "", fmt.Errorf("could not move current executable out of the way: %w", err)
		}
		if err := os.Rename(tmpPath, exePath); err != nil {
			// Roll back if rename fails
			_ = os.Rename(oldPath, exePath)
			return "", fmt.Errorf("could not install new executable: %w", err)
		}
	} else {
		if err := os.Rename(tmpPath, exePath); err != nil {
			_ = os.Remove(tmpPath)
			return "", fmt.Errorf("could not replace executable: %w", err)
		}
	}

	return exePath, nil
}

// verifyReleaseChecksum fetches checksums.txt from the same release URL directory (if present)
// and verifies the downloaded binary's SHA-256 digest before installation.
func verifyReleaseChecksum(client *http.Client, downloadURL, actualSHA string) error {
	lastSlash := strings.LastIndex(downloadURL, "/")
	if lastSlash <= 0 {
		return nil
	}
	assetName := downloadURL[lastSlash+1:]
	checksumURL := downloadURL[:lastSlash+1] + "checksums.txt"

	req, err := http.NewRequest("GET", checksumURL, nil)
	if err != nil {
		return fmt.Errorf("failed to create checksums request: %w", err)
	}
	req.Header.Set("User-Agent", "agy-md-editor/"+AppVersion)

	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("failed to fetch checksums.txt: %w", err)
	}
	defer resp.Body.Close()

	// Older releases without checksums.txt remain installable
	if resp.StatusCode == http.StatusNotFound {
		return nil
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("failed to fetch checksums.txt (status %d)", resp.StatusCode)
	}

	data, err := io.ReadAll(io.LimitReader(resp.Body, 64*1024))
	if err != nil {
		return fmt.Errorf("failed to read checksums.txt: %w", err)
	}

	for _, line := range strings.Split(string(data), "\n") {
		fields := strings.Fields(line)
		if len(fields) >= 2 {
			expectedHash := strings.ToLower(fields[0])
			name := filepath.Base(strings.TrimPrefix(fields[1], "*"))
			if name == assetName {
				if expectedHash != strings.ToLower(actualSHA) {
					return fmt.Errorf("checksum mismatch for %s: expected %s, got %s", assetName, expectedHash, actualSHA)
				}
				return nil
			}
		}
	}
	return fmt.Errorf("checksums.txt does not contain an entry for %s", assetName)
}

// isNewerVersion compares semantic versions like "0.5.0" > "0.4.6".
func isNewerVersion(latest, current string) bool {
	lParts := parseSemver(latest)
	cParts := parseSemver(current)
	for i := 0; i < 3; i++ {
		if lParts[i] > cParts[i] {
			return true
		}
		if lParts[i] < cParts[i] {
			return false
		}
	}
	return false
}

func parseSemver(v string) [3]int {
	v = strings.TrimPrefix(strings.TrimSpace(v), "v")
	if idx := strings.IndexAny(v, "-+"); idx != -1 {
		v = v[:idx]
	}
	parts := strings.Split(v, ".")
	var res [3]int
	for i := 0; i < 3 && i < len(parts); i++ {
		n, _ := strconv.Atoi(parts[i])
		res[i] = n
	}
	return res
}
