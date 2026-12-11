//go:build !linux && !windows

package workspace

import "fmt"

func moveToSystemTrash(_ string) error {
	return fmt.Errorf("system trash not supported on this platform")
}
