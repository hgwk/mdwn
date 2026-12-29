package cli

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// installerAt is an app at a path of its own, over a home folder made for the
// test. Nothing here may reach the real one.
func installerAt(t *testing.T, app string) Installer {
	t.Helper()
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	home := filepath.Join(root, "home")
	binary := filepath.Join(root, app, "Contents", "MacOS", "MDWN")
	for path, mode := range map[string]os.FileMode{binary: 0o755, filepath.Join(home, ".zshrc"): 0o644} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte("#!/bin/sh\n"), mode); err != nil {
			t.Fatal(err)
		}
	}
	return Installer{home: home, binary: binary}
}

func everythingIn(t *testing.T, home string) []string {
	t.Helper()
	var found []string
	err := filepath.WalkDir(home, func(path string, _ os.DirEntry, err error) error {
		found = append(found, path)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return found
}

func TestLookingWritesNothing(t *testing.T) {
	app := installerAt(t, "MDWN.app")
	before := everythingIn(t, app.home)
	setup := app.Look()
	if setup.Command.State != missing || setup.Guide[0].State != missing || setup.Guide[1].State != notUsed {
		t.Fatalf("%+v", setup)
	}
	if after := everythingIn(t, app.home); !slices.Equal(before, after) {
		t.Fatalf("looking made %q", after)
	}
}

func TestTheCommandIsInstalledTwiceAndRemovedTwice(t *testing.T) {
	app := installerAt(t, "MDWN.app")
	for range 2 {
		if err := app.InstallCommand(); err != nil {
			t.Fatal(err)
		}
	}
	link := filepath.Join(app.home, ".local", "bin", "mdwn")
	if to, err := os.Readlink(link); err != nil || to != app.binary || app.Look().Command.State != installed {
		t.Fatalf("%q %v %+v", to, err, app.Look())
	}
	for range 2 {
		if err := app.RemoveCommand(); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := os.Lstat(link); !os.IsNotExist(err) || app.Look().Command.State != missing {
		t.Fatalf("still there: %v", err)
	}
	if _, err := os.Stat(app.binary); err != nil {
		t.Fatalf("the app itself went: %v", err)
	}
}

func TestWhatIsNotThisAppsIsNeitherReplacedNorRemoved(t *testing.T) {
	for name, put := range map[string]func(link string) error{
		"a file":                    func(link string) error { return os.WriteFile(link, []byte("mine"), 0o755) },
		"a folder":                  func(link string) error { return os.Mkdir(link, 0o755) },
		"a link to another program": func(link string) error { return os.Symlink("/bin/sh", link) },
		"a link to nothing":         func(link string) error { return os.Symlink("/gone/other", link) },
	} {
		t.Run(name, func(t *testing.T) {
			app := installerAt(t, "MDWN.app")
			link := app.link().path()
			if err := os.MkdirAll(filepath.Dir(link), 0o755); err != nil {
				t.Fatal(err)
			}
			if err := put(link); err != nil {
				t.Fatal(err)
			}
			before, _ := os.Lstat(link)
			for _, act := range []func() error{app.InstallCommand, app.ReplaceCommand, app.RemoveCommand} {
				if err := act(); err == nil || !strings.Contains(err.Error(), "left as it is") {
					t.Fatalf("%v", err)
				}
			}
			after, err := os.Lstat(link)
			if err != nil || !os.SameFile(before, after) || app.Look().Command.State != notOurs {
				t.Fatalf("%v %+v", err, app.Look())
			}
		})
	}
}

// Moving the app leaves its link leading nowhere. Only that link, and only when
// asked, is pointed at the app that is running.
func TestTheLinkOfAMovedAppIsReplacedWhenAsked(t *testing.T) {
	app := installerAt(t, "MDWN.app")
	link := app.link().path()
	if err := app.ReplaceCommand(); err == nil {
		t.Fatal("replaced a link that is not there")
	}
	if err := os.MkdirAll(filepath.Dir(link), 0o755); err != nil {
		t.Fatal(err)
	}
	gone := filepath.Join(filepath.Dir(app.home), "old", "MDWN.app", "Contents", "MacOS", "MDWN")
	if err := os.Symlink(gone, link); err != nil {
		t.Fatal(err)
	}
	if setup := app.Look(); setup.Command.State != movedApp || setup.LeadsTo != gone {
		t.Fatalf("%+v", setup)
	}
	for _, act := range []func() error{app.InstallCommand, app.RemoveCommand} {
		if err := act(); err == nil {
			t.Fatal("changed without being asked to replace it")
		}
	}
	// The app is back where the link leads: it works, and is somebody's.
	if err := os.MkdirAll(filepath.Dir(gone), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(gone, nil, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := app.ReplaceCommand(); err == nil || app.Look().Command.State != notOurs {
		t.Fatalf("%v %+v", err, app.Look())
	}
	if err := os.Remove(gone); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := app.ReplaceCommand(); err != nil || app.Look().Command.State != installed {
			t.Fatalf("%v %+v", err, app.Look())
		}
	}
	if left, err := os.ReadDir(filepath.Dir(link)); err != nil || len(left) != 1 {
		t.Fatalf("%v %v", left, err)
	}
}

func TestAnAppThatWillMoveIsWarnedAbout(t *testing.T) {
	loose := installerAt(t, "Downloads/MDWN.app")
	if warning := loose.Look().Warning; !strings.Contains(warning, "not in the Applications folder") {
		t.Errorf("%q", warning)
	}
	kept := installerAt(t, "home/Applications/MDWN.app")
	if warning := kept.Look().Warning; warning != "" {
		t.Errorf("%q", warning)
	}
	quarantined := installerAt(t, "AppTranslocation/1-2/d/MDWN.app")
	if err := quarantined.InstallCommand(); err == nil || !strings.Contains(err.Error(), "temporary place") {
		t.Errorf("%v", err)
	}
	if quarantined.Look().Command.State != missing {
		t.Error("linked to a copy that goes away")
	}
}

func TestTheGuideIsTheOneOfTheCommand(t *testing.T) {
	app := installerAt(t, "MDWN.app")
	if err := os.Mkdir(filepath.Join(app.home, ".claude"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := app.SetUpGuide(); err != nil {
		t.Fatal(err)
	}
	places := skillPlaces{home: app.home}
	if guide := app.Look().Guide; guide[0].State != installed || guide[1].State != installed || guide[2].State != notUsed {
		t.Fatalf("%+v", guide)
	}
	if err := os.WriteFile(places.file(), []byte(skillStub+"older\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if state := app.Look().Guide[0].State; state != outdated {
		t.Fatalf("%q", state)
	}
	if err := app.SetUpGuide(); err != nil || app.Look().Guide[0].State != installed {
		t.Fatalf("%v", err)
	}
	if err := app.RemoveGuide(); err != nil || app.Look().Guide[0].State != missing {
		t.Fatalf("%v", err)
	}
	if err := os.MkdirAll(places.folder(), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(places.file(), []byte("mine"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := app.SetUpGuide(); err == nil || strings.Contains(err.Error(), "mdwn: ") || !strings.Contains(err.Error(), "left as it is") {
		t.Fatalf("%v", err)
	}
}

// shellThat is a shell with startup files that do what the script says.
func shellThat(t *testing.T, script string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "shell")
	if err := os.WriteFile(path, []byte("#!/bin/sh\n"+script+"\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestTheTerminalsOwnPathDecides(t *testing.T) {
	app := installerAt(t, "MDWN.app")
	folder := filepath.Dir(app.link().path())
	other := t.TempDir()
	run := `; shift 3; exec /bin/sh -c "$1"`

	app.shell = shellThat(t, `echo Welcome; PATH="/usr/bin:`+folder+`/"`+run)
	if found, err := app.InTerminal(); err != nil || !found.OnPath || found.Runs != "" {
		t.Fatalf("before installing: %+v %v", found, err)
	}
	if err := app.InstallCommand(); err != nil {
		t.Fatal(err)
	}
	if found, err := app.InTerminal(); err != nil || found.Runs != app.link().path() {
		t.Fatalf("%+v %v", found, err)
	}
	if err := os.WriteFile(filepath.Join(other, "mdwn"), nil, 0o755); err != nil {
		t.Fatal(err)
	}
	app.shell = shellThat(t, `PATH="`+other+`:`+folder+`"`+run)
	if found, err := app.InTerminal(); err != nil || found.Runs != filepath.Join(other, "mdwn") || !found.OnPath {
		t.Fatalf("%+v %v", found, err)
	}
	app.shell = shellThat(t, `PATH=/usr/bin`+run)
	if found, err := app.InTerminal(); err != nil || found.OnPath || found.Runs != "" {
		t.Fatalf("%+v %v", found, err)
	}
	app.shell = shellThat(t, `exit 3`)
	if _, err := app.InTerminal(); err == nil {
		t.Fatal("a shell that says nothing was believed")
	}
}

func TestRealShellsSayTheirPath(t *testing.T) {
	for _, shell := range []string{"/bin/zsh", "/bin/bash"} {
		if _, err := os.Stat(shell); err != nil {
			continue
		}
		app := installerAt(t, "MDWN.app")
		t.Setenv("HOME", app.home) // the test's own startup files, never the user's
		t.Setenv("ZDOTDIR", app.home)
		line := []byte("echo hello\nexport PATH=\"$HOME/.local/bin:$PATH\"\n")
		for _, file := range []string{".zshrc", ".bash_profile"} {
			if err := os.WriteFile(filepath.Join(app.home, file), line, 0o644); err != nil {
				t.Fatal(err)
			}
		}
		app.shell = shell
		started := time.Now()
		found, err := app.InTerminal()
		if err != nil || !found.OnPath {
			t.Fatalf("%s: %+v %v", shell, found, err)
		}
		t.Logf("%s answered in %v", shell, time.Since(started))
	}
}
