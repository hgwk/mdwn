package workspace

import (
	"errors"
	"fmt"
	"os"
)

// A refusal names the item so the reader knows which one it is about, but the
// name comes from them and has no length. The reason is the useful part; the
// name only has to be recognisable.
const refusalNameLimit = 48

const missingFromWorkspace = "is no longer in this workspace"

func shortName(name string) string {
	runes := []rune(name)
	if len(runes) <= refusalNameLimit {
		return name
	}
	return string(runes[:refusalNameLimit]) + "…"
}

func entryRefusal(err error, rawName string) error {
	return refusal(err, rawName, missingFromWorkspace, "cannot be created here")
}

func openRefusal(err error, rawName string) error {
	return refusal(err, rawName, missingFromWorkspace, "cannot be read")
}

// A path handed over by Finder may never have belonged to this workspace.
func externalFileRefusal(err error, rawName string) error {
	return refusal(err, rawName, "could not be found", "cannot be read")
}

func renameRefusal(err error, rawName string) error {
	return refusal(err, rawName, missingFromWorkspace, "cannot be renamed here")
}

func moveRefusal(err error, rawName string) error {
	return refusal(err, rawName, missingFromWorkspace, "cannot be moved here")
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
