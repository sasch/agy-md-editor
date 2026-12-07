//go:build !windows && !linux

package clipboard

import "fmt"

// CopyPNG is not natively implemented on this platform; the frontend falls back to navigator.clipboard.
func CopyPNG(pngBytes []byte) error {
	return fmt.Errorf("native PNG clipboard copy not supported on this platform")
}
