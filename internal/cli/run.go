package cli

import (
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"

	"MDWN/internal/control"
)

// The command's exit statuses.
const (
	done    = 0
	notDone = 1
	misuse  = 2
)

// Environment is what the command reaches outside itself, so a test can give
// it another computer.
type Environment struct {
	Version string
	Stdout  io.Writer
	Stderr  io.Writer
	// Terminal says Stdout is one, which obeys some of what it is sent.
	Terminal bool
	// Watched says Stderr is one, where somebody may be looking.
	Watched       bool
	CurrentFolder string
	Home          string
	// Address is the app's socket.
	Address func() (string, error)
	// StartApp starts the app and returns without waiting for it.
	StartApp func(address string) error
	// StartTime is how long a started app has to begin listening.
	StartTime time.Duration
}

// System is the computer the command is running on.
func System(version string) Environment {
	folder, _ := os.Getwd()
	home, _ := os.UserHomeDir()
	return Environment{
		Version: version, Stdout: os.Stdout, Stderr: os.Stderr,
		Terminal: isTerminal(os.Stdout), Watched: isTerminal(os.Stderr),
		CurrentFolder: folder, Home: home,
		Address: control.Address, StartApp: startApp, StartTime: 20 * time.Second,
	}
}

func isTerminal(file *os.File) bool {
	shown, err := file.Stat()
	return err == nil && shown.Mode()&os.ModeCharDevice != 0
}

// Run does what the arguments ask and returns the exit status.
func Run(arguments []string, env Environment) int {
	parsed, err := parse(arguments)
	if err == nil {
		err = env.do(parsed)
	}
	if err == nil {
		return done
	}
	if !errors.Is(err, errAlreadySaid) {
		fmt.Fprintf(env.Stderr, "mdwn: %s\n", visible(err.Error()))
	}
	var misused usageError
	if errors.As(err, &misused) {
		fmt.Fprintln(env.Stderr, "Run mdwn --help for the commands.")
		return misuse
	}
	return notDone
}

// errAlreadySaid is a failure whose result was printed as the answer.
var errAlreadySaid = errors.New("already said")

func (env Environment) do(parsed command) error {
	switch parsed.name {
	case "help":
		fmt.Fprintf(env.Stdout, usage, env.Version)
	case "version":
		fmt.Fprintf(env.Stdout, "mdwn %s\n", env.Version)
	case "open":
		return env.open(parsed)
	case "diff":
		return env.diff(parsed)
	case "current":
		return env.current(parsed.json)
	case "selection":
		return env.selection(parsed.json)
	case "skill":
		return env.skill(parsed.sub)
	}
	return nil
}

func (env Environment) open(parsed command) error {
	found, err := resolveTarget(parsed.path, env.CurrentFolder, env.Home)
	if err != nil {
		return err
	}
	if parsed.wait && found.isDir {
		return errors.New("--wait needs a document: a folder has no tab to close")
	}
	if parsed.note != "" && found.isDir {
		return errors.New("--note needs a document: it is shown above one")
	}
	call, err := env.callStarting(control.Request{
		Command: control.Open, Path: found.path, IsDir: found.isDir, Line: found.line, Wait: parsed.wait,
		Note: parsed.note, From: parsed.from,
	})
	if err != nil {
		return err
	}
	defer call.Close()
	opened, err := next(call)
	if err != nil {
		return err
	}
	if opened.Line > 0 && opened.Line != found.line {
		fmt.Fprintf(env.Stderr, "There is no line %d in %s; it was opened at its last, line %d.\n", found.line, visible(found.path), opened.Line)
	}
	if !parsed.wait {
		return nil
	}
	if env.Watched {
		fmt.Fprintf(env.Stderr, "Close %s in MDWN to come back here.\n", visible(filepath.Base(found.path)))
	}
	closed, err := next(call)
	if errors.Is(err, control.ErrHungUp) {
		return errors.New("MDWN quit before the document was closed")
	}
	if err != nil || !parsed.json {
		return err
	}
	if closed.Outcome == nil {
		return errors.New("the document was closed, but MDWN could not tell what changed in it")
	}
	return env.printJSON(closed.Outcome)
}

func (env Environment) diff(parsed command) error {
	var paths [2]string
	for index, typed := range []string{parsed.path, parsed.other} {
		found, err := resolveTarget(typed, env.CurrentFolder, env.Home)
		if err != nil {
			return err
		}
		if found.isDir {
			return fmt.Errorf("%q is a folder; diff compares two documents", typed)
		}
		paths[index] = found.path
	}
	if paths[0] == paths[1] {
		return errors.New("both paths name the same document")
	}
	call, err := env.callStarting(control.Request{Command: control.Diff, Path: paths[0], Other: paths[1]})
	if err != nil {
		return err
	}
	defer call.Close()
	_, err = next(call)
	return err
}

// callStarting makes a request of the app, starting it when it is not running.
func (env Environment) callStarting(request control.Request) (*control.Call, error) {
	address, err := env.Address()
	if err != nil {
		return nil, err
	}
	call, err := control.Dial(address, request)
	if !errors.Is(err, control.ErrNotRunning) {
		return call, err
	}
	release, err := control.HoldStart(address, env.StartTime)
	if err != nil {
		return nil, err
	}
	defer release()
	// Another command may have started it while this one waited its turn.
	if call, err = control.Dial(address, request); !errors.Is(err, control.ErrNotRunning) {
		return call, err
	}
	if err := env.StartApp(address); err != nil {
		return nil, fmt.Errorf("MDWN could not be started: %w", err)
	}
	for deadline := time.Now().Add(env.StartTime); time.Now().Before(deadline); {
		time.Sleep(50 * time.Millisecond)
		call, err = control.Dial(address, request)
		if !errors.Is(err, control.ErrNotRunning) {
			return call, err
		}
	}
	return nil, errors.New("MDWN was started but is not answering")
}

func next(call *control.Call) (control.Answer, error) {
	answer, err := call.Next()
	if err == nil && answer.Failure != "" {
		err = errors.New(answer.Failure)
	}
	return answer, err
}

// ask makes a request of an app already running, and never starts one.
func (env Environment) ask(name string) (control.Answer, error) {
	address, err := env.Address()
	if err != nil {
		return control.Answer{}, err
	}
	call, err := control.Dial(address, control.Request{Command: name})
	if err != nil {
		return control.Answer{}, err
	}
	defer call.Close()
	return next(call)
}
