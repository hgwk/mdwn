//go:build darwin

package workspace

/*
#include <errno.h>
#include <libproc.h>
#include <stdlib.h>
#include <sys/fcntl.h>
#include <sys/proc_info.h>
#include <unistd.h>

// Another process of this user that holds the file open for writing, or 0. The
// newest are listed first and the last found is kept: the shell, not what it runs.
// By device and inode, since a name can have been put on another file since.
// proc_listpidspath answers the same in 300 ms where this takes 15: it asks for
// the path of every file every process has open.
static pid_t mdwn_open_for_writing(uint32_t device, uint64_t inode) {
	int size = proc_listpids(PROC_RUID_ONLY, getuid(), NULL, 0);
	if (size <= 0) return 0;
	size += 64 * sizeof(pid_t); // some may start meanwhile
	pid_t *pids = malloc(size), found = 0;
	if (!pids) return 0;
	size = proc_listpids(PROC_RUID_ONLY, getuid(), pids, size);
	struct proc_fdinfo *open = NULL;
	int room = 0;
	for (int i = 0; i < size / (int)sizeof(pid_t); i++) {
		if (pids[i] <= 0 || pids[i] == getpid()) continue;
		int need = proc_pidinfo(pids[i], PROC_PIDLISTFDS, 0, NULL, 0);
		if (need <= 0) continue;
		if (need > room) {
			struct proc_fdinfo *larger = realloc(open, need);
			if (!larger) break;
			open = larger, room = need;
		}
		int got = proc_pidinfo(pids[i], PROC_PIDLISTFDS, 0, open, room);
		for (int j = 0; j < got / (int)sizeof *open; j++) {
			if (open[j].proc_fdtype != PROX_FDTYPE_VNODE) continue;
			struct vnode_fdinfo file;
			if (proc_pidfdinfo(pids[i], open[j].proc_fd, PROC_PIDFDVNODEINFO, &file, sizeof file) != sizeof file) continue;
			if (file.pvi.vi_stat.vst_ino == inode && file.pvi.vi_stat.vst_dev == device && (file.pfi.fi_openflags & FWRITE)) {
				found = pids[i];
				break;
			}
		}
	}
	free(open);
	free(pids);
	return found;
}
*/
import "C"

import (
	"os"
	"syscall"
	"unsafe"
)

// openForWriting names another program that holds the file open for writing.
// What it has still to write would go to the file a save took out of the folder,
// and be on no disk that anybody can reach. A program of another user, and one on
// another computer, cannot be seen; the file is then saved as if there were none.
func openForWriting(info os.FileInfo) (program string, open bool) {
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok {
		return "", false
	}
	pid := C.mdwn_open_for_writing(C.uint32_t(stat.Dev), C.uint64_t(stat.Ino))
	if pid == 0 {
		return "", false
	}
	var name [2 * C.MAXCOMLEN]C.char
	if C.proc_name(pid, unsafe.Pointer(&name[0]), C.uint32_t(len(name))) <= 0 {
		return "", true
	}
	return C.GoString(&name[0]), true
}
