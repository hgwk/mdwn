// Package cli is the mdwn command: the app's own binary, given arguments. It
// draws no window. What it shows of the app it asks the running app for.
package cli

import (
	"errors"
	"fmt"
	"slices"
	"strings"

	"MDWN/internal/control"
)

// command is one parsed command line.
type command struct {
	name  string // help, version, open, diff, current, selection or skill
	path  string // open and diff, as typed
	other string // diff, the second
	sub   string // skill
	wait  bool
	json  bool
	note  string // open, what to say beside the document
	from  string // and who says it
}

// usageError is a command line that cannot be read, as against a command that
// could not be done.
type usageError struct{ message string }

func (e usageError) Error() string { return e.message }

func misused(format string, values ...any) error {
	return usageError{fmt.Sprintf(format, values...)}
}

func parse(arguments []string) (command, error) {
	if len(arguments) == 0 {
		return command{}, errors.New("no command")
	}
	first, rest := arguments[0], arguments[1:]
	if len(rest) > 0 && !strings.HasPrefix(first, "-") && (rest[0] == "--help" || rest[0] == "-h") {
		return command{name: "help"}, nil // of one command: they are all on one page
	}
	switch first {
	case "-h", "--help", "help":
		return command{name: "help"}, nil
	case "-v", "--version", "version":
		return command{name: "version"}, nil
	case "current", "selection":
		parsed := command{name: first}
		for _, argument := range rest {
			if argument != "--json" {
				return command{}, misused("usage: mdwn %s [--json]", first)
			}
			parsed.json = true
		}
		return parsed, nil
	case "skill":
		if len(rest) == 1 {
			switch rest[0] {
			case "show", "setup", "status", "remove":
				return command{name: "skill", sub: rest[0]}, nil
			}
		}
		return command{}, misused("usage: mdwn skill <show|setup|status|remove>")
	case "open":
		return parseOpen(rest)
	case "diff":
		if len(rest) > 0 && rest[0] == "--" {
			rest = rest[1:] // a path may start with a dash after this
		} else if index := slices.IndexFunc(rest, func(each string) bool { return strings.HasPrefix(each, "-") }); index >= 0 {
			return command{}, misused("unknown option: %s", rest[index])
		}
		if len(rest) != 2 || rest[0] == "" || rest[1] == "" {
			return command{}, misused("usage: mdwn diff <path> <path>")
		}
		return command{name: "diff", path: rest[0], other: rest[1]}, nil
	}
	return parseOpen(arguments)
}

func parseOpen(arguments []string) (command, error) {
	parsed := command{name: "open"}
	paths, first := 0, ""
	options := true
	for index := 0; index < len(arguments); index++ {
		argument := arguments[index]
		switch {
		case options && (argument == "--note" || argument == "--from"):
			index++
			if index == len(arguments) {
				return command{}, misused("%s needs words after it", argument)
			}
			name, into, limit := "the note", &parsed.note, control.NoteLimit
			if argument == "--from" {
				name, into, limit = "the sender", &parsed.from, control.SenderLimit
			}
			words, err := control.Words(name, arguments[index], limit)
			if err != nil {
				return command{}, misused("%v", err)
			}
			*into = words
		case options && argument == "--json":
			parsed.json = true
		case options && argument == "--":
			options = false // a path may start with a dash after this
		case options && (argument == "--wait" || argument == "-w"):
			parsed.wait = true
		case options && strings.HasPrefix(argument, "-"):
			return command{}, misused("unknown option: %s", argument)
		default:
			if paths == 0 {
				first = argument
			}
			parsed.path = argument
			paths++
		}
	}
	if paths > 1 && isBareWord(first) {
		return command{}, misused("%q is not a command, and mdwn opens one path at a time", first)
	}
	if paths > 1 {
		return command{}, misused("one path at a time; mdwn diff <path> <path> shows two documents side by side")
	}
	if parsed.path == "" {
		return command{}, misused("usage: mdwn [open] [--wait [--json]] [--note <words> [--from <name>]] <path>[:line]")
	}
	if parsed.json && !parsed.wait {
		return command{}, misused("--json goes with --wait: it tells what changed by the time the tab closed. Elsewhere it comes last, as in mdwn current --json")
	}
	if parsed.from != "" && parsed.note == "" {
		return command{}, misused("--from goes with --note")
	}
	return parsed, nil
}

const usage = `mdwn %s - open Markdown in MDWN, and read what its window shows

Usage:
  mdwn [open] <path>[:line]       Open a document or a folder, starting MDWN if needed
                                  A line past the end opens the last, and says so
                                  A range, as :3-9 or #L3-9, opens at its first
  mdwn [open] --wait <path>       The same, and wait until its tab is closed
       --wait --json              Then print whether the file changed, and which lines
       --note <words>             Say something above the document, until it is dismissed
       --from <name>              Who says it, with --note
  mdwn diff <path> <path>         Two documents side by side, as they are on disk
                                  or, for one that is open, as it is in MDWN
  mdwn current [--json]           The folder, the document in front, the caret and the tabs
  mdwn selection [--json]         The text selected in the document in front
  mdwn skill show                 Print the guide for AI agents
  mdwn skill setup|status|remove  Point AI agents on this computer at that guide
  mdwn --help | --version

MDWN opens .md and .markdown files only. So EDITOR="mdwn --wait" suits a program
that hands its editor a .md file, as Claude Code does, and not git, which hands
it COMMIT_EDITMSG.

current and selection never start MDWN. A path named like a command is written
./current, and one that starts with a dash follows --.

Exit status: 0 done, 1 not done, 2 the command line was wrong.
`
