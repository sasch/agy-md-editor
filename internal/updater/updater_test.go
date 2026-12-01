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
}
