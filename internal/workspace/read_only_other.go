//go:build !windows

package workspace

import "os"

func platformReadOnly(*os.File) bool { return false }
