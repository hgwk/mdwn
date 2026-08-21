//go:build !darwin

package workspace

import "os"

func finderLabelFromFile(*os.File) int { return 0 }
