package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
)

// A refusal names the item so the reader knows which one it is about, but the
// name comes from them and has no length. The reason is the useful part; the
// name only has to be recognisable.
const refusalNameLimit = 48

const unreadable = "cannot be read with the current permissions. Allow reading it, then try again"

const missingFromWorkspace = "is no longer in this workspace"

func shortName(name string) string {
	runes := []rune(name)
	if len(runes) <= refusalNameLimit {
		return name
	}
	return string(runes[:refusalNameLimit]) + "…"
}

func entryRefusal(err error, rawName string) error {
	return refusal(err, rawName, missingFromWorkspace, "cannot be created here with the current permissions. Allow changing this folder, then try again")
}

// The path walk every operation goes through cannot name the operation, because
// all of them use it. Read, rename, move, trash, colour and icon all resolve
// through rejectSymlinkComponents, and when its os.Lstat is refused the walk was
// reporting entryRefusal's create wording: clicking a document inside a folder
// that is readable but not searchable - mode 444 - to read it said "cannot be
// created here". So this says what is true whatever asked: the path could not be
// examined, and permissions are why. refusal_operation_test.go holds the earlier
// half of this, where each operation that can name itself does.
func unexaminableRefusal(err error, rawName string) error {
	return refusal(err, rawName, missingFromWorkspace, "cannot be reached with the current permissions")
}

// Not a real file and not a folder: a named pipe, a socket, a device. Named the
// way the other "this is not the kind of thing MDWN opens" refusals are.
func notARealEntryRefusal(rawName string) error {
	return fmt.Errorf("%q is not a file MDWN can open", shortName(rawName))
}

func openRefusal(err error, rawName string) error {
	return refusal(err, rawName, missingFromWorkspace, unreadable)
}

// Finder metadata operations name the entry and say which change was
// refused: the colour write reports through fsetxattr, whose error is a bare errno
// - "permission denied", measured in the app with no subject at all - and the icon
// writes report through AppKit with a message that named Finder and no entry.
// Every other refusal on the paths that reach this one names the file - it
// cannot be read, it is outside the workspace - and this said only "only
// markdown documents are supported". It is the easiest one for a reader to
// reach: Open With on a .txt from Finder, or several files at once, where the
// sentence did not say which of them was turned away.
func notMarkdownRefusal(path string) error {
	return fmt.Errorf("%q is not a Markdown document", shortName(filepath.Base(path)))
}

// The entry operations take folders as well, so they cannot say "document".
// Same reason as the one above: everything else on these paths quotes the name.
func notMarkdownEntryRefusal(path string) error {
	return fmt.Errorf("%q is not a Markdown document or a folder", shortName(filepath.Base(path)))
}

func colorRefusal(err error, rawName string) error {
	return refusal(err, rawName, missingFromWorkspace, "cannot be given a color with the current permissions. Allow changing it, then try again")
}

// The icon writes go through AppKit, which reports that it would not do it and
// nothing about why, so there is no cause to branch on: unlike the colour, whose
// fsetxattr gives a real errno. Whether the entry is still there was settled
// before the call, so the only thing left to say is which change was refused.
func iconRefusal(_ error, rawName string) error {
	return fmt.Errorf("%q cannot be given an icon", shortName(rawName))
}

func iconResetRefusal(_ error, rawName string) error {
	return fmt.Errorf("%q cannot have its icon reset", shortName(rawName))
}

// A path handed over by Finder may never have belonged to this workspace.
func externalFileRefusal(err error, rawName string) error {
	return refusal(err, rawName, "could not be found", unreadable)
}

func renameRefusal(err error, rawName string) error {
	return refusal(err, rawName, missingFromWorkspace, "cannot be renamed here with the current permissions. Allow changing its folder, then try again")
}

func pictureRefusal(err error, rawFolder string) error {
	return refusal(err, rawFolder, missingFromWorkspace, "cannot be written to with the current permissions. Allow changing this folder, then try again")
}

func moveRefusal(err error, rawName string) error {
	return refusal(err, rawName, missingFromWorkspace, "cannot be moved here with the current permissions. Allow changing both folders, then try again")
}

func refusal(err error, rawName, missing, denied string) error {
	name := shortName(rawName)
	switch {
	case err == nil:
		return nil
	case errors.Is(err, os.ErrExist):
		return fmt.Errorf("%q already exists", name)
	case errors.Is(err, os.ErrNotExist):
		return fmt.Errorf("%q %s", name, missing)
	case errors.Is(err, os.ErrPermission):
		return fmt.Errorf("%q %s", name, denied)
	}
	return fmt.Errorf("%q could not be used: %w", name, bareCause(err))
}

// bareCause drops the paths a filesystem error prints and keeps the cause.
func bareCause(err error) error {
	var linkError *os.LinkError
	if errors.As(err, &linkError) {
		return linkError.Err
	}
	var pathError *os.PathError
	if errors.As(err, &pathError) {
		return pathError.Err
	}
	return err
}
