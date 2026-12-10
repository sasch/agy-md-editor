package updater

import (
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestIsNewerVersion(t *testing.T) {
	cases := []struct {
		latest  string
		current string
		want    bool
	}{
		{"0.6.4", "0.6.3", true},
		{"v0.7.0", "0.6.4", true},
		{"1.0.0", "0.9.9", true},
		{"0.6.4", "0.6.4", false},
		{"0.6.3", "0.6.4", false},
		{"0.5.0", "0.6.0", false},
	}
	for _, tc := range cases {
		if got := isNewerVersion(tc.latest, tc.current); got != tc.want {
			t.Errorf("isNewerVersion(%q, %q) = %v, want %v", tc.latest, tc.current, got, tc.want)
		}
	}
}

func TestVerifyReleaseChecksum(t *testing.T) {
	payload := []byte("binary-payload")
	sum := sha256.Sum256(payload)
	validHash := hex.EncodeToString(sum[:])

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/v1/checksums.txt":
			_, _ = w.Write([]byte(validHash + "  agy-md-editor\n"))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	client := srv.Client()

	// Matching hash succeeds
	if err := verifyReleaseChecksum(client, srv.URL+"/v1/agy-md-editor", validHash); err != nil {
		t.Fatalf("expected valid checksum to pass, got: %v", err)
	}

	// Mismatched hash fails
	if err := verifyReleaseChecksum(client, srv.URL+"/v1/agy-md-editor", "deadbeef"); err == nil {
		t.Fatalf("expected checksum mismatch error, got nil")
	}

	// Missing checksums.txt (404) stays backward-compatible
	if err := verifyReleaseChecksum(client, srv.URL+"/v0/agy-md-editor", "anything"); err != nil {
		t.Fatalf("expected 404 checksums.txt to be allowed, got: %v", err)
	}

	// checksums.txt present (200) without an entry for the asset must fail closed
	if err := verifyReleaseChecksum(client, srv.URL+"/v1/agy-md-editor.exe", validHash); err == nil {
		t.Fatalf("expected error when checksums.txt omits target asset, got nil")
	}

	// Network failure fetching checksums.txt must fail closed
	srv.Close()
	if err := verifyReleaseChecksum(client, srv.URL+"/v1/agy-md-editor", validHash); err == nil {
		t.Fatalf("expected error when checksums.txt fetch fails over network, got nil")
	}
}

func TestValidateDownloadURL(t *testing.T) {
	valid := []string{
		"https://github.com/sasch/agy-md-editor/releases/download/v0.11.1/agy-md-editor",
		"https://github.com/sasch/agy-md-editor/releases/download/v0.11.1/agy-md-editor.exe",
	}
	for _, u := range valid {
		if err := validateDownloadURL(u); err != nil {
			t.Errorf("expected valid URL %q, got error: %v", u, err)
		}
	}

	invalid := []string{
		"http://github.com/sasch/agy-md-editor/releases/download/v0.11.1/agy-md-editor",
		"https://github.com/sasch/agy-md-editor/releases/download/../../../evil/repo/releases/download/v1/bin",
		"https://github.com/sasch/agy-md-editor/releases/download/v0.11.1/agy-md-editor?foo=bar",
		"https://github.com/sasch/agy-md-editor/releases/download/v0.11.1/sub/agy-md-editor",
		"https://evil.example.com/sasch/agy-md-editor/releases/download/v0.11.1/agy-md-editor",
	}
	for _, u := range invalid {
		if err := validateDownloadURL(u); err == nil {
			t.Errorf("expected invalid URL %q to be rejected", u)
		}
	}
}

func TestCheckForUpdateFallbackOn403Redirect(t *testing.T) {
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/releases/latest":
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"message":"API rate limit exceeded"}`))
		case "/web/releases/latest":
			http.Redirect(w, r, srv.URL+"/sasch/agy-md-editor/releases/tag/v0.7.8", http.StatusFound)
		case "/download/v0.7.8/agy-md-editor":
			if r.Method != http.MethodHead {
				w.WriteHeader(http.StatusMethodNotAllowed)
				return
			}
			w.Header().Set("Content-Length", "18396336")
			w.WriteHeader(http.StatusOK)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	info, err := checkForUpdateWithEndpoints(
		srv.Client(),
		srv.URL+"/api/releases/latest",
		srv.URL+"/web/releases/latest",
		srv.URL+"/download/",
		"0.7.7",
		"agy-md-editor",
	)
	if err != nil {
		t.Fatalf("expected web fallback to succeed, got error: %v", err)
	}
	if !info.UpdateAvailable {
		t.Fatalf("expected UpdateAvailable=true for 0.7.8 > 0.7.7")
	}
	if info.LatestVersion != "0.7.8" {
		t.Fatalf("LatestVersion = %q, want %q", info.LatestVersion, "0.7.8")
	}
	wantDownload := srv.URL + "/download/v0.7.8/agy-md-editor"
	if info.DownloadURL != wantDownload {
		t.Fatalf("DownloadURL = %q, want %q", info.DownloadURL, wantDownload)
	}
	if info.AssetSize != 18396336 {
		t.Fatalf("AssetSize = %d, want %d", info.AssetSize, 18396336)
	}
	wantReleaseURL := srv.URL + "/sasch/agy-md-editor/releases/tag/v0.7.8"
	if info.ReleaseURL != wantReleaseURL {
		t.Fatalf("ReleaseURL = %q, want %q", info.ReleaseURL, wantReleaseURL)
	}
}

func TestCheckForUpdateFallbackOn429JSON(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/releases/latest":
			w.WriteHeader(http.StatusTooManyRequests)
		case "/web/releases/latest":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"tag_name":"v0.7.9"}`))
		case "/download/v0.7.9/agy-md-editor.exe":
			w.WriteHeader(http.StatusNotFound)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	info, err := checkForUpdateWithEndpoints(
		srv.Client(),
		srv.URL+"/api/releases/latest",
		srv.URL+"/web/releases/latest",
		srv.URL+"/download/",
		"0.7.8",
		"agy-md-editor.exe",
	)
	if err != nil {
		t.Fatalf("expected JSON web fallback to succeed, got error: %v", err)
	}
	if !info.UpdateAvailable || info.LatestVersion != "0.7.9" {
		t.Fatalf("unexpected UpdateInfo: %+v", info)
	}
	if info.DownloadURL != "" {
		t.Fatalf("expected empty DownloadURL when asset returns 404, got %q", info.DownloadURL)
	}
}

func TestCheckForUpdateBothFail(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusForbidden)
	}))
	defer srv.Close()

	_, err := checkForUpdateWithEndpoints(
		srv.Client(),
		srv.URL+"/api/releases/latest",
		srv.URL+"/web/releases/latest",
		srv.URL+"/download/",
		"0.7.8",
		"agy-md-editor",
	)
	if err == nil {
		t.Fatalf("expected error when both API and web fallback fail")
	}
}
