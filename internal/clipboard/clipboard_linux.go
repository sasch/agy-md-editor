//go:build linux

package clipboard

import (
	"bytes"
	"fmt"
	"os"
	"os/exec"
)

// CopyPNG writes raw PNG bytes to the Linux clipboard using wl-copy (Wayland) or xclip (X11).
func CopyPNG(pngBytes []byte) error {
	if len(pngBytes) == 0 {
		return fmt.Errorf("empty PNG payload")
	}

	// Prefer wl-copy when running under Wayland
	if os.Getenv("WAYLAND_DISPLAY") != "" {
		if wlCopy, err := exec.LookPath("wl-copy"); err == nil {
			cmd := exec.Command(wlCopy, "--type", "image/png")
			cmd.Stdin = bytes.NewReader(pngBytes)
			cmd.Stdout = nil
			cmd.Stderr = nil
			if err := cmd.Run(); err == nil {
				return nil
			}
		}
	}

	// Fallback to xclip (X11 / XWayland)
	if xclip, err := exec.LookPath("xclip"); err == nil {
		cmd := exec.Command(xclip, "-selection", "clipboard", "-t", "image/png", "-i")
		cmd.Stdin = bytes.NewReader(pngBytes)
		cmd.Stdout = nil
		cmd.Stderr = nil
		if err := cmd.Run(); err == nil {
			return nil
		}
	}

	// Secondary Wayland check if WAYLAND_DISPLAY wasn't set but wl-copy is present
	if wlCopy, err := exec.LookPath("wl-copy"); err == nil {
		cmd := exec.Command(wlCopy, "--type", "image/png")
		cmd.Stdin = bytes.NewReader(pngBytes)
		cmd.Stdout = nil
		cmd.Stderr = nil
		if err := cmd.Run(); err == nil {
			return nil
		}
	}

	return fmt.Errorf("no Linux PNG clipboard utility found (install wl-copy or xclip)")
}
