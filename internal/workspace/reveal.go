package workspace

import (
	"fmt"
	"net/url"
	"os"
	"strings"
)

// formatFileURI encodes an absolute filesystem path as a file:// URI.
// Commas are percent-encoded because dbus-send splits array:string values on commas.
func formatFileURI(absPath string) string {
	u := &url.URL{
		Scheme: "file",
		Path:   absPath,
	}
	return strings.ReplaceAll(u.String(), ",", "%2C")
}

// formatWindowsExplorerSelectCmdLine builds a raw Windows command line for explorer.exe /select,"<path>".
// Go's exec.Command quoting wraps "/select,<path with spaces>" in outer quotes, which Explorer mishandles.
func formatWindowsExplorerSelectCmdLine(absPath string) string {
	normalized := strings.ReplaceAll(absPath, "/", `\`)
	cleaned := strings.ReplaceAll(normalized, `"`, "")
	return `explorer.exe /select,"` + cleaned + `"`
}

// RevealInFileManager validates that absPath exists and reveals it in the native OS file manager.
func RevealInFileManager(absPath string) error {
	if strings.TrimSpace(absPath) == "" {
		return fmt.Errorf("invalid path")
	}
	if _, err := os.Stat(absPath); err != nil {
		return fmt.Errorf("file does not exist: %w", err)
	}
	return revealInFileManager(absPath)
}
