//go:build linux

package workspace

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"time"
)

func revealInFileManager(absPath string) error {
	if dbusBin, err := exec.LookPath("dbus-send"); err == nil {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		uri := formatFileURI(absPath)
		cmd := exec.CommandContext(
			ctx,
			dbusBin,
			"--session",
			"--dest=org.freedesktop.FileManager1",
			"--type=method_call",
			"--print-reply",
			"/org/freedesktop/FileManager1",
			"org.freedesktop.FileManager1.ShowItems",
			"array:string:"+uri,
			"string:",
		)
		if err := cmd.Run(); err == nil {
			return nil
		}
	}

	targetDir := absPath
	if info, err := os.Stat(absPath); err == nil && !info.IsDir() {
		targetDir = filepath.Dir(absPath)
	}
	cmd := exec.Command("xdg-open", targetDir)
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() {
		_ = cmd.Wait()
	}()
	return nil
}
