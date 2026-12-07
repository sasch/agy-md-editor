//go:build windows

package clipboard

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"os/exec"
	"strings"
	"syscall"
)

// CopyPNG writes raw PNG bytes to the Windows clipboard via PowerShell without flashing a console window.
func CopyPNG(pngBytes []byte) error {
	if len(pngBytes) == 0 {
		return fmt.Errorf("empty PNG payload")
	}

	b64 := base64.StdEncoding.EncodeToString(pngBytes)
	script := `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$b64 = [Console]::In.ReadToEnd().Trim()
$bytes = [Convert]::FromBase64String($b64)
$ms = New-Object System.IO.MemoryStream(,$bytes)
$img = [System.Drawing.Image]::FromStream($ms)
[System.Windows.Forms.Clipboard]::SetImage($img)
$img.Dispose()
$ms.Dispose()
`
	cmd := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-STA", "-Command", script)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	cmd.Stdin = strings.NewReader(b64)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("windows clipboard image copy failed: %v (%s)", err, strings.TrimSpace(stderr.String()))
	}
	return nil
}
