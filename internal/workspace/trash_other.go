//go:build !darwin

package workspace

import (
	"errors"
	"runtime"
)

func moveToSystemTrash(string) error {
	return errors.New("moving items to the system trash is not supported on " + runtime.GOOS)
}

func systemTrashSupport() TrashSupport {
	return TrashSupport{
		Supported:   false,
		Platform:    runtime.GOOS,
		DisplayName: "Trash",
		Recoverable: false,
		Reason:      "Moving items to the system trash is not supported on this platform.",
	}
}
