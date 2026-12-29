package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"MDWN/internal/workspace"
)

// stopAfterReading has the first read of a document stop once it has the text
// and before it answers, until let is closed.
func stopAfterReading(t *testing.T) (reading, let chan struct{}) {
	t.Helper()
	reading, let = make(chan struct{}), make(chan struct{})
	// Let go when the test fails too, or what waits for it never ends.
	t.Cleanup(func() {
		select {
		case <-let:
		default:
			close(let)
		}
	})
	first := true
	readDocument = func(service *workspace.Service, path string) (workspace.Document, error) {
		document, err := service.Read(path)
		if first {
			first = false
			close(reading)
			<-let
		}
		return document, err
	}
	t.Cleanup(func() { readDocument = (*workspace.Service).Read })
	return reading, let
}

type answered struct {
	document workspace.Document
	err      error
}

func readInBackground(app *App, path string) chan answered {
	answer := make(chan answered, 1)
	go func() {
		document, err := app.ReadDocument(path)
		answer <- answered{document, err}
	}()
	return answer
}

func inBackground(do func() error) chan error {
	ended := make(chan error, 1)
	go func() { ended <- do() }()
	return ended
}

func within[T any](t *testing.T, answer <-chan T, what string) T {
	t.Helper()
	select {
	case got := <-answer:
		return got
	case <-time.After(5 * time.Second):
		t.Fatalf("%s did not end", what)
		panic("unreachable")
	}
}

func TestASaveDoesNotWaitForAnotherDocumentToOpen(t *testing.T) {
	app := searchedApp(t)
	other, err := app.ReadDocument(filepath.Join(app.workspace.Root(), "00.md"))
	if err != nil {
		t.Fatal(err)
	}
	reading, let := stopAfterReading(t)
	answer := readInBackground(app, filepath.Join(app.workspace.Root(), "01.md"))
	within(t, reading, "the read")

	saving := inBackground(func() error {
		_, err := app.SaveDocument(other.Path, "typed\n", other.Version, other.Identity)
		return err
	})
	if err := within(t, saving, "a save beside a read"); err != nil {
		t.Fatal(err)
	}

	close(let)
	if got := within(t, answer, "the read"); got.err != nil || got.document.Content != "plan\n" {
		t.Fatalf("%+v", got)
	}
}

// What it read is the text of before the save. Given to the window after the
// save, it would be another program's change, and take back what was typed.
func TestAReadThatASaveOvertookGivesWhatWasSaved(t *testing.T) {
	app := searchedApp(t)
	path := filepath.Join(app.workspace.Root(), "00.md")
	before, err := app.ReadDocument(path)
	if err != nil {
		t.Fatal(err)
	}
	reading, let := stopAfterReading(t)
	answer := readInBackground(app, path)
	within(t, reading, "the read")
	var saved workspace.Document
	saving := inBackground(func() (err error) {
		saved, err = app.SaveDocument(path, "typed\n", before.Version, before.Identity)
		return err
	})
	if err := within(t, saving, "a save of the document being read"); err != nil {
		t.Fatal(err)
	}
	close(let)

	got := within(t, answer, "the read")

	if got.err != nil || got.document != saved {
		t.Fatalf("read %+v, saved %+v", got, saved)
	}
}

func TestAReadThatAMoveOvertookSaysTheDocumentIsNotThere(t *testing.T) {
	elsewhere := t.TempDir()
	for what, change := range map[string]func(*App, workspace.Document) error{
		"a rename": func(app *App, document workspace.Document) error {
			_, err := app.RenameEntry(document.Path, "renamed", document.Identity)
			return err
		},
		"another folder": func(app *App, _ workspace.Document) error {
			_, err := app.ReopenWorkspace(elsewhere)
			return err
		},
	} {
		t.Run(what, func(t *testing.T) {
			app := searchedApp(t)
			document, err := app.ReadDocument(filepath.Join(app.workspace.Root(), "00.md"))
			if err != nil {
				t.Fatal(err)
			}
			reading, let := stopAfterReading(t)
			answer := readInBackground(app, document.Path)
			within(t, reading, "the read")
			if err := within(t, inBackground(func() error { return change(app, document) }), what); err != nil {
				t.Fatal(err)
			}
			close(let)
			if got := within(t, answer, "the read"); got.err == nil {
				t.Fatalf("answered %q as if it were still there", got.document.Path)
			}
		})
	}
}

// Someone typing in a document on a drive slower than the pauses between saves.
func TestAReadOvertakenAgainAndAgainStillEnds(t *testing.T) {
	app := searchedApp(t)
	path := filepath.Join(app.workspace.Root(), "00.md")
	document, err := app.ReadDocument(path)
	if err != nil {
		t.Fatal(err)
	}
	texts := 0
	readDocument = func(service *workspace.Service, path string) (workspace.Document, error) {
		read, readErr := service.Read(path)
		if app.workspaceMu.TryLock() {
			app.workspaceMu.Unlock()
			texts++
			if document, err = app.SaveDocument(path, strings.Repeat("x", texts), document.Version, document.Identity); err != nil {
				t.Error(err)
			}
		}
		return read, readErr
	}
	t.Cleanup(func() { readDocument = (*workspace.Service).Read })

	got := within(t, readInBackground(app, path), "the read")

	onDisk, err := os.ReadFile(path)
	if err != nil || got.err != nil || got.document.Content != string(onDisk) {
		t.Fatalf("%+v, on disk %q", got, onDisk)
	}
}
