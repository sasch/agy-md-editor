package workspace

import (
	"path/filepath"
	"testing"
)

func TestFormatFileURI(t *testing.T) {
	cases := []struct {
		name string
		in   string
		want string
	}{
		{
			name: "plain path",
			in:   "/home/sasch/notes/hello.md",
			want: "file:///home/sasch/notes/hello.md",
		},
		{
			name: "spaces and reserved chars",
			in:   "/home/sasch/my notes/doc #1?a=b%20.md",
			want: "file:///home/sasch/my%20notes/doc%20%231%3Fa=b%2520.md",
		},
		{
			name: "comma escaped for dbus-send",
			in:   "/home/sasch/notes/a,b,c.md",
			want: "file:///home/sasch/notes/a%2Cb%2Cc.md",
		},
		{
			name: "german umlauts",
			in:   "/home/sasch/Notizen/Übersicht äöüß.md",
			want: "file:///home/sasch/Notizen/%C3%9Cbersicht%20%C3%A4%C3%B6%C3%BC%C3%9F.md",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := formatFileURI(tc.in); got != tc.want {
				t.Fatalf("formatFileURI(%q) = %q, want %q", tc.in, got, tc.want)
			}
		})
	}
}

func TestFormatWindowsExplorerSelectCmdLine(t *testing.T) {
	cases := []struct {
		name string
		in   string
		want string
	}{
		{
			name: "standard path",
			in:   `C:\notes\hello.md`,
			want: `explorer.exe /select,"C:\notes\hello.md"`,
		},
		{
			name: "spaces and forward slashes",
			in:   `G:/Shared drives/1 SL intern/My Note.md`,
			want: `explorer.exe /select,"G:\Shared drives\1 SL intern\My Note.md"`,
		},
		{
			name: "UNC path",
			in:   `\\fileserver\Share\folder with space\note.md`,
			want: `explorer.exe /select,"\\fileserver\Share\folder with space\note.md"`,
		},
		{
			name: "strips embedded quotes",
			in:   `"C:\notes\quoted".md`,
			want: `explorer.exe /select,"C:\notes\quoted.md"`,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := formatWindowsExplorerSelectCmdLine(tc.in); got != tc.want {
				t.Fatalf("formatWindowsExplorerSelectCmdLine(%q) = %q, want %q", tc.in, got, tc.want)
			}
		})
	}
}

func TestRevealInFileManagerMissingFile(t *testing.T) {
	if err := RevealInFileManager(""); err == nil {
		t.Fatalf("expected error for empty path")
	}
	missing := filepath.Join(t.TempDir(), "does-not-exist.md")
	if err := RevealInFileManager(missing); err == nil {
		t.Fatalf("expected error for missing file")
	}
}
