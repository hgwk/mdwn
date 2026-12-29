package cli

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"golang.org/x/text/unicode/norm"

	"MDWN/internal/workspace"
)

// target is what an open names: a document or folder that exists, by its
// absolute path, and the line asked for, or 0.
type target struct {
	path  string
	isDir bool
	line  int
}

// A line, and the column compilers and grep put after it or the end of a range,
// which are let go. The second form is that of the references MDWN copies.
var lineSuffix = regexp.MustCompile(`^(.+?)(?::|#L)([0-9]+)(?:[:-]L?[0-9]+)?:?$`)

// resolveTarget reads a path as typed. A colon is allowed in a file's name, so
// what exists exactly as typed is that file, and only then is a line looked for.
func resolveTarget(typed, currentFolder, home string) (target, error) {
	found, err := existing(typed, currentFolder, home)
	line := 0
	if errors.Is(err, os.ErrNotExist) {
		if parts := lineSuffix.FindStringSubmatch(typed); parts != nil {
			if number, numberErr := strconv.Atoi(parts[2]); numberErr == nil {
				if other, otherErr := existing(parts[1], currentFolder, home); otherErr == nil {
					found, err, line = other, nil, max(number, 1)
				}
			}
		}
	}
	if errors.Is(err, os.ErrNotExist) {
		return target{}, notThere(typed, currentFolder)
	}
	if err != nil {
		return target{}, err
	}
	if found.isDir {
		return found, nil
	}
	if !workspace.IsMarkdownName(found.path) {
		return target{}, fmt.Errorf("%q is not a Markdown document; MDWN opens .md and .markdown files", typed)
	}
	found.line = line
	return found, nil
}

// notThere says where a path was looked for: a program that calls mdwn may be in
// another folder than it takes itself to be.
func notThere(typed, currentFolder string) error {
	switch {
	case isBareWord(typed):
		return fmt.Errorf("%q does not exist in %q, and there is no such command; mdwn --help lists them", typed, currentFolder)
	case filepath.IsAbs(typed) || strings.HasPrefix(typed, "~") || currentFolder == "":
		return fmt.Errorf("%q does not exist", typed)
	}
	return fmt.Errorf("%q does not exist in %q", typed, currentFolder)
}

// isBareWord is for what may have been meant as a command.
func isBareWord(typed string) bool { return !strings.ContainsAny(typed, "./:~") }

func existing(typed, currentFolder, home string) (target, error) {
	path := typed
	// The shell expands ~ on its own; a path in quotes, or from another
	// program, arrives with it.
	if rest, isHome := strings.CutPrefix(typed, "~"); isHome && home != "" && (rest == "" || rest[0] == '/') {
		path = home + rest
	}
	if !filepath.IsAbs(path) && currentFolder != "" {
		path = currentFolder + string(filepath.Separator) + path
	}
	if goesUp(path) {
		real, err := filepath.EvalSymlinks(path)
		if err != nil {
			real = path // for the system to say why
		} else if there, err := os.Stat(filepath.Clean(path)); err == nil {
			if info, err := os.Stat(real); err == nil && os.SameFile(there, info) {
				real = filepath.Clean(path) // the way there it was named by
			}
		}
		path = real
	} else {
		path = filepath.Clean(path)
	}
	info, err := os.Stat(path)
	if errors.Is(err, os.ErrPermission) {
		return target{}, fmt.Errorf("%q cannot be reached with the current permissions", typed)
	}
	if err != nil {
		return target{}, os.ErrNotExist
	}
	return target{path: asOnDisk(path), isDir: info.IsDir()}, nil
}

// goesUp says whether a path has a "..", which leads out of the folder a link
// leads to and not of the one the link is in.
func goesUp(path string) bool {
	return slices.Contains(strings.Split(filepath.ToSlash(path), "/"), "..")
}

// asOnDisk spells a path the way its folders list it. macOS finds a file
// whatever the case and whichever way its Hangul is composed, and the app knows
// its documents by the names listed: opened under another spelling, one file
// would have two tabs. A folder that cannot be listed keeps what was typed.
func asOnDisk(path string) string {
	parent := filepath.Dir(path)
	if parent == path {
		return path
	}
	name := filepath.Base(path)
	parent = asOnDisk(parent)
	kept := filepath.Join(parent, name)
	folder, err := os.Open(parent)
	if err != nil {
		return kept
	}
	defer folder.Close()
	names, err := folder.Readdirnames(-1)
	if err != nil {
		return kept
	}
	other := ""
	for _, listed := range names {
		if listed == name {
			return kept
		}
		if other == "" && strings.EqualFold(norm.NFC.String(listed), norm.NFC.String(name)) {
			other = listed
		}
	}
	if other == "" {
		return kept
	}
	return filepath.Join(parent, other)
}
