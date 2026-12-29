//go:build darwin

package workspace

import (
	"errors"
	"os"

	"golang.org/x/sys/unix"
)

// deleteAccess is _DELETE_OK of <unistd.h>, which the unix package leaves out.
const deleteAccess = 1 << 12

// replacingIsForbidden asks whether the document may be taken out of its folder,
// as a save does when it puts a new file in its place. An access list can forbid
// that of a document it lets be written. A folder that takes no new files is
// told of on its own.
func replacingIsForbidden(directory *saveDirectory, name string) bool {
	if directoryIsReadOnly(directory) {
		return false
	}
	err := unix.Faccessat(int(directory.file.Fd()), name, deleteAccess, 0)
	return errors.Is(err, os.ErrPermission)
}
