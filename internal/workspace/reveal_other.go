//go:build !windows && !linux && !darwin

package workspace

import (
	"fmt"
	"runtime"
)

func revealInFileManager(string) error {
	return fmt.Errorf("reveal in file manager is not supported on %s", runtime.GOOS)
}
