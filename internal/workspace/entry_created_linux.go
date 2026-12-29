package workspace

import "golang.org/x/sys/unix"

// A stat does not say on Linux.
func statCreated(*unix.Stat_t) string { return "" }
