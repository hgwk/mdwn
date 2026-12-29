package control

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
)

// AddressVariable names another socket than the usual one, to run a second
// copy of the app beside the first - for a test, above all.
const AddressVariable = "MDWN_SOCKET"

// Address is where the app listens and the command calls.
func Address() (string, error) {
	path := os.Getenv(AddressVariable)
	if path == "" {
		support, err := os.UserConfigDir()
		if err != nil {
			return "", err
		}
		path = filepath.Join(support, "MDWN", "cli", "mdwn.sock")
	}
	// The kernel keeps the path in a fixed field, and says only "invalid
	// argument" for one that does not fit.
	limit := 107
	if runtime.GOOS != "linux" && runtime.GOOS != "windows" {
		limit = 103
	}
	if len(path) > limit {
		return "", fmt.Errorf("the socket path is %d bytes long and the system allows %d; set %s to a shorter one: %s",
			len(path), limit, AddressVariable, path)
	}
	return path, nil
}
