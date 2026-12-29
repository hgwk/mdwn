package cli

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// commandLink is ~/.local/bin/mdwn, which makes the app's own binary the mdwn
// command.
type commandLink struct {
	home   string
	binary string // the app's, with no link left in its path
}

func (l commandLink) path() string { return filepath.Join(l.home, ".local", "bin", "mdwn") }

// state is what is at the link's place, and where a link there leads.
func (l commandLink) state() (state placeState, leadsTo string) {
	if _, err := os.Lstat(l.path()); errors.Is(err, os.ErrNotExist) {
		return missing, ""
	}
	to, err := os.Readlink(l.path())
	if err != nil {
		return notOurs, ""
	}
	whole := to
	if !filepath.IsAbs(whole) {
		whole = filepath.Join(filepath.Dir(l.path()), whole)
	}
	if _, err := os.Lstat(whole); errors.Is(err, os.ErrNotExist) && strings.HasSuffix(filepath.Clean(whole), "/MDWN.app/Contents/MacOS/MDWN") {
		return movedApp, to
	}
	if real, err := filepath.EvalSymlinks(whole); err == nil {
		whole = real
	}
	if filepath.Clean(whole) == l.binary {
		return installed, to
	}
	return notOurs, to
}

var errTemporary = errors.New("macOS is running MDWN from a temporary place. Move MDWN to the Applications folder, open it from there and install the command then")

// refusal says what is in the way, for a place that is not this app's.
func (l commandLink) refusal(leadsTo string) error {
	if _, err := os.Lstat(l.path()); errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("%s is no longer there, so nothing was changed", l.path())
	}
	if leadsTo == "" {
		return fmt.Errorf("%s is a file of its own, so it was left as it is", l.path())
	}
	return fmt.Errorf("%s leads to %s, so it was left as it is", l.path(), leadsTo)
}

func (l commandLink) install() error {
	switch state, leadsTo := l.state(); {
	case state == installed:
		return nil
	case state != missing:
		return l.refusal(leadsTo)
	case isTemporary(l.binary):
		return errTemporary
	}
	if err := os.MkdirAll(filepath.Dir(l.path()), 0o755); err != nil {
		return err
	}
	// Never over anything: a file put there since it was looked at stops this.
	return os.Symlink(l.binary, l.path())
}

// replace points the link an MDWN that was moved or deleted left behind at this
// one. No other link is touched.
func (l commandLink) replace() error {
	switch state, leadsTo := l.state(); {
	case state == installed:
		return nil
	case state != movedApp:
		return l.refusal(leadsTo)
	case isTemporary(l.binary):
		return errTemporary
	}
	// Made beside it and moved over it, so there is a link whatever fails.
	folder, err := os.MkdirTemp(filepath.Dir(l.path()), ".mdwn-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(folder)
	made := filepath.Join(folder, "mdwn")
	if err := os.Symlink(l.binary, made); err != nil {
		return err
	}
	return os.Rename(made, l.path())
}

func (l commandLink) remove() error {
	switch state, leadsTo := l.state(); state {
	case missing:
		return nil
	case notOurs, movedApp:
		return l.refusal(leadsTo)
	}
	return os.Remove(l.path())
}

// warning is why a link to this app may stop working, or "".
func (l commandLink) warning() string {
	switch {
	case isTemporary(l.binary):
		return "macOS is running MDWN from a temporary place, where a link to it would not last. Move MDWN to the Applications folder and open it from there."
	case strings.HasPrefix(l.binary, "/Applications/"),
		strings.HasPrefix(l.binary, filepath.Join(l.home, "Applications")+string(filepath.Separator)):
		return ""
	}
	return "MDWN is not in the Applications folder. The command stops working if MDWN is moved or deleted."
}

// isTemporary is for an app opened where it was downloaded: until it is moved,
// macOS runs a copy of it at a random path that goes away.
func isTemporary(binary string) bool { return strings.Contains(binary, "/AppTranslocation/") }
