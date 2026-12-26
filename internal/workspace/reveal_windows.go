//go:build windows

package workspace

import (
	"os/exec"
	"syscall"
)

func revealInFileManager(absPath string) error {
	explorerBin, err := exec.LookPath("explorer.exe")
	if err != nil {
		explorerBin = "explorer.exe"
	}
	cmd := exec.Command(explorerBin)
	cmd.SysProcAttr = &syscall.SysProcAttr{
		CmdLine: formatWindowsExplorerSelectCmdLine(absPath),
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() {
		_ = cmd.Wait()
	}()
	return nil
}
