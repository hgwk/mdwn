package workspace

import (
	"os"
	"os/exec"
	"testing"
)

// Each platform builds its own files, and the tests run only on the one at
// hand, so a name declared for some platforms and used by all of them passes
// every test here and fails elsewhere: ErrVolumeCannotReplace lived in a file
// for macOS and Linux while the save refusal every platform shares named it,
// and Windows no longer compiled. Vetting for the others, tests included,
// catches that where the tests are run.
func TestThePackageBuildsForEveryPlatform(t *testing.T) {
	if testing.Short() {
		t.Skip("builds the package for other platforms")
	}
	goTool, err := exec.LookPath("go")
	if err != nil {
		t.Skip("no go tool to build with")
	}
	for _, platform := range []string{"windows", "linux", "freebsd"} {
		t.Run(platform, func(t *testing.T) {
			vet := exec.Command(goTool, "vet", ".")
			vet.Env = append(os.Environ(), "GOOS="+platform, "GOARCH=amd64", "CGO_ENABLED=0")
			if output, err := vet.CombinedOutput(); err != nil {
				t.Fatalf("%s: %v\n%s", platform, err, output)
			}
		})
	}
}
