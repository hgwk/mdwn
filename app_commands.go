package main

import (
	"context"
	"errors"
	"log"
	"os"

	"MDWN/internal/control"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// listenForCommands lets the mdwn command reach this app. Without it the app
// works as ever, so a failure is logged rather than shown.
func (a *App) listenForCommands() {
	address, err := control.Address()
	if err == nil {
		_, err = control.Listen(address, a.serveCommand)
	}
	if err != nil {
		log.Printf("the mdwn command cannot reach this window: %v", err)
	}
}

func (a *App) serveCommand(ctx context.Context, request control.Request, reply func(control.Answer)) {
	if request.Command == control.Diff {
		texts, err := a.textsToCompare(request.Path, request.Other)
		if err != nil {
			reply(control.Answer{Failure: err.Error()})
			return
		}
		request.Texts = texts
	}
	if request.Command == control.Open || request.Command == control.Diff {
		if request.IsDir {
			request.Path = a.asOpenFolder(request.Path)
		}
		// Whatever comes of it, the reader is wanted here: the document, or a
		// question about unsaved changes.
		runtime.WindowUnminimise(a.ctx)
		runtime.WindowShow(a.ctx)
	}
	if request.Wait {
		reply = a.tellingWhatChanged(reply)
	}
	a.commands.Serve(ctx, request, reply)
}

// asOpenFolder gives the folder already open the path it was opened by, so
// asking for it by another - through a link, say - does not open it again.
func (a *App) asOpenFolder(path string) string {
	a.workspaceMu.Lock()
	open := a.workspace.Root()
	a.workspaceMu.Unlock()
	if open == "" {
		return path
	}
	asked, askedErr := os.Stat(path)
	there, thereErr := os.Stat(open)
	if askedErr == nil && thereErr == nil && os.SameFile(asked, there) {
		return open
	}
	return path
}

// textsToCompare reads documents wherever they are, for the window to show and
// not to open: nothing in the window can ask for this.
func (a *App) textsToCompare(paths ...string) ([]control.Text, error) {
	reader := a.workspaceReader()
	texts := make([]control.Text, 0, len(paths))
	compared := make(map[string]string, len(paths))
	for _, path := range paths {
		document, err := reader.ReadToCompare(path)
		if err != nil {
			return nil, err
		}
		texts = append(texts, control.Text{Path: document.Path, Content: document.Content})
		compared[document.Path] = path
	}
	a.workspaceMu.Lock()
	defer a.workspaceMu.Unlock()
	a.compared = compared
	return texts, nil
}

// ComparedFiles reads again the documents the last diff named, under the paths
// the window knows them by, so a comparison follows its files. The window names
// none itself. One that cannot be read just now is left out, unless it is gone.
func (a *App) ComparedFiles() []control.Text {
	a.workspaceMu.Lock()
	reader, compared := a.workspace.Reader(), a.compared // replaced, never changed
	a.workspaceMu.Unlock()
	texts := make([]control.Text, 0, len(compared))
	for shown, path := range compared {
		if document, err := reader.ReadToCompare(path); err == nil {
			texts = append(texts, control.Text{Path: shown, Content: document.Content})
		} else if _, err := os.Stat(path); errors.Is(err, os.ErrNotExist) {
			texts = append(texts, control.Text{Path: shown, Gone: true})
		}
	}
	return texts
}

// tellingWhatChanged adds to the answer that a document has closed how its file
// differs from what it was when it opened.
func (a *App) tellingWhatChanged(reply func(control.Answer)) func(control.Answer) {
	read := func(path string) (string, error) {
		document, err := a.workspaceReader().ReadToCompare(path)
		return document.Content, err
	}
	var before string
	var unread error
	return func(answer control.Answer) {
		switch {
		case answer.Failure != "":
		case !answer.Closed:
			before, unread = read(answer.Path)
		case unread == nil:
			after, err := read(answer.Path)
			outcome := control.Outcome{Path: answer.Path, Changed: err != nil || after != before,
				Unreadable: err != nil, Changes: []control.LineChange{}}
			if err == nil {
				outcome.Changes = control.Changes(before, after)
			}
			answer.Outcome = &outcome
		}
		reply(answer)
	}
}

func (a *App) emitCommand() {
	a.launchMu.Lock()
	ctx := a.ctx
	a.launchMu.Unlock()
	if ctx != nil {
		runtime.EventsEmit(ctx, "mdwn:cli-request")
	}
}

// TakeCommands hands the frontend what the mdwn command has asked for.
func (a *App) TakeCommands() []control.Asked { return a.commands.Take() }

// AnswerCommand is the frontend's answer to one of them.
func (a *App) AnswerCommand(id int, answer control.Answer) { a.commands.Reply(id, answer) }

// CommandDocumentClosed says the tab a command is waiting on has closed, and
// where its document was. It is false when the command is no longer there.
func (a *App) CommandDocumentClosed(id int, path string) bool {
	return a.commands.DocumentClosed(id, path)
}
