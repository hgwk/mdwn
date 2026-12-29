//go:build !darwin

package workspace

import "os"

func openForWriting(os.FileInfo) (program string, open bool) { return "", false }
