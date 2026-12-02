package updater

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

const (
	AppVersion       = "0.6.5"
	GitHubRepo       = "sasch/agy-md-editor"
	LatestReleaseAPI = "https://api.github.com/repos/" + GitHubRepo + "/releases/latest"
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

// CheckForUpdate queries GitHub's public latest release API and compares versions.
func CheckForUpdate() (*UpdateInfo, error) {
	client := &http.Client{Timeout: 10 * time.Second}
	req, err := http.NewRequest("GET", LatestReleaseAPI, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "agy-md-editor/"+AppVersion)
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
	expectedAsset := "agy-md-editor"
	if runtime.GOOS == "windows" {
		expectedAsset = "agy-md-editor.exe"
	}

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
		CurrentVersion:  AppVersion,
		LatestVersion:   latest,
		UpdateAvailable: isNewerVersion(latest, AppVersion),
		ReleaseNotes:    rel.Body,
		ReleaseURL:      rel.HTMLURL,
		DownloadURL:     downloadURL,
		AssetName:       assetName,
		AssetSize:       assetSize,
	}, nil
}

// DownloadAndInstall streams the new binary from GitHub and safely replaces the running executable.
// Returns the path of the updated executable so the caller can relaunch it.
func DownloadAndInstall(downloadURL string, onProgress func(percent int, downloaded, total int64)) (string, error) {
	if !strings.HasPrefix(downloadURL, AllowedPrefix) {
		return "", fmt.Errorf("untrusted update download URL")
	}

	exePath, err := os.Executable()
	if err != nil {
		return "", fmt.Errorf("cannot locate running executable: %w", err)
	}
	if resolved, err := filepath.EvalSymlinks(exePath); err == nil {
		exePath = resolved
	}

	client := &http.Client{Timeout: 5 * time.Minute}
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
		return nil
	}
	req.Header.Set("User-Agent", "agy-md-editor/"+AppVersion)

	resp, err := client.Do(req)
	if err != nil {
		return nil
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
	return nil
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
