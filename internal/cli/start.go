package cli

import (
	"bytes"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"

	"MDWN/internal/control"
)

// startApp starts the app this binary belongs to: never another copy of it
// that happens to be installed. On macOS the system is asked to, so the app is
// not a child of the terminal and does not answer for its permissions with it.
func startApp(address string) error {
	binary, err := os.Executable()
	if err != nil {
		return err
	}
	if binary, err = filepath.EvalSymlinks(binary); err != nil {
		return err
	}
	bundle := filepath.Dir(filepath.Dir(filepath.Dir(binary)))
	if runtime.GOOS != "darwin" || filepath.Ext(bundle) != ".app" {
		return exec.Command(binary).Start()
	}
	// -n because no app is listening: without it the system may bring forward
	// one of the same name that cannot answer.
	arguments := []string{"-n"}
	if os.Getenv(control.AddressVariable) != "" {
		arguments = append(arguments, "--env", control.AddressVariable+"="+address)
	}
	said, err := exec.Command("/usr/bin/open", append(arguments, bundle)...).CombinedOutput()
	if err != nil && len(bytes.TrimSpace(said)) > 0 {
		return errors.New(string(bytes.TrimSpace(said)))
	}
	return err
}
