//go:build darwin

package workspace

import "os/exec"

func revealInFileManager(absPath string) error {
	cmd := exec.Command("open", "-R", absPath)
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() {
		_ = cmd.Wait()
	}()
	return nil
}
