//go:build linux

package workspace

import (
	"fmt"
	"os/exec"
)

func moveToSystemTrash(abs string) error {
	gioBin, err := exec.LookPath("gio")
	if err != nil {
		return fmt.Errorf("gio not found: %w", err)
	}
	cmd := exec.Command(gioBin, "trash", abs)
	if out, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("gio trash failed: %v (%s)", err, string(out))
	}
	return nil
}
