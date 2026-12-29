//go:build darwin || freebsd

package workspace

import "golang.org/x/sys/unix"

func statCreated(stat *unix.Stat_t) string { return createdAt(stat.Btim.Nano()) }
