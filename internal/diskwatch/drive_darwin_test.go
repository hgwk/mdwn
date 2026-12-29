package diskwatch

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

// FSEvents says nothing when the drive a folder is on is taken away: its
// documents went on reading "Saved" until the window was next looked at.
func TestTellsOfADriveTakenAwayAndPutBack(t *testing.T) {
	if testing.Short() {
		t.Skip("makes a disk image")
	}
	image, volume := filepath.Join(t.TempDir(), "drive.dmg"), filepath.Join(t.TempDir(), "drive")
	run := func(arguments ...string) {
		t.Helper()
		if output, err := exec.Command("hdiutil", arguments...).CombinedOutput(); err != nil {
			t.Skipf("no disk image here: %v: %s", err, output)
		}
	}
	attach := func() { run("attach", image, "-mountpoint", volume, "-nobrowse", "-quiet") }
	run("create", "-size", "10m", "-fs", "APFS", "-volname", "mdwn-test", "-quiet", image)
	attach()
	t.Cleanup(func() { _ = exec.Command("hdiutil", "detach", volume, "-force", "-quiet").Run() })
	root := filepath.Join(volume, "notes")
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	told := make(chan struct{}, 100)
	watcher, err := Watch(root, func() { told <- struct{}{} })
	if err != nil {
		t.Fatal(err)
	}
	defer watcher.Close()
	quiet := func() {
		for {
			select {
			case <-told:
			case <-time.After(time.Second):
				return
			}
		}
	}
	expect := func(what string) {
		t.Helper()
		select {
		case <-told:
		case <-time.After(5 * time.Second):
			t.Fatalf("nothing was told %s", what)
		}
	}
	quiet()
	run("detach", volume, "-force", "-quiet")
	expect("when the drive went")
	quiet()
	attach()
	expect("when it came back")
	quiet()
	if err := os.WriteFile(filepath.Join(root, "new.md"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	expect("of a change after it came back")
}
