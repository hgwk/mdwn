// Package control is how the mdwn command and the running app talk: a socket
// only this user can reach, one request a connection, answered by the app.
//
// The app has no other way in. Nothing here changes a document, and a
// document's text leaves only as the selection the reader made.
package control

// The commands a request can carry.
const (
	Open      = "open"
	Current   = "current"
	Selection = "selection"
	Diff      = "diff"
)

// Request is what the command asks of the app.
type Request struct {
	Command string `json:"command"`
	// Path is absolute, for Open and Diff: a document, or a folder when IsDir.
	Path  string `json:"path,omitempty"`
	IsDir bool   `json:"isDir,omitempty"`
	// Line is 1-based, or 0 for none.
	Line int `json:"line,omitempty"`
	// Wait asks for a second answer once the document's tab has closed.
	Wait bool `json:"wait,omitempty"`
	// Note is what the caller says to the reader beside the document, for Open,
	// and From who it says it is.
	Note string `json:"note,omitempty"`
	From string `json:"from,omitempty"`
	// Other is the second document, for Diff, as Path is the first.
	Other string `json:"other,omitempty"`
	// Texts are those two as they are on disk. The app reads them before the
	// window is asked: a caller names files and never sends their text.
	Texts []Text `json:"texts,omitempty"`
}

// Text is a document as it is on disk.
type Text struct {
	Path    string `json:"path"`
	Content string `json:"content"`
	// Gone says there is no file there any more, so Content is empty.
	Gone bool `json:"gone,omitempty"`
}

// Asked is a request as the window is handed it, with the number to answer by.
type Asked struct {
	ID int `json:"id"`
	Request
}

// Answer is what came of a request. Failure is a sentence for the reader, and
// empty when it was done.
type Answer struct {
	Failure string `json:"failure,omitempty"`
	Path    string `json:"path,omitempty"`
	// Line is where a document was opened, when a line was asked for: its last
	// when it has no such line.
	Line      int            `json:"line,omitempty"`
	Closed    bool           `json:"closed,omitempty"`
	Outcome   *Outcome       `json:"outcome,omitempty"`
	State     *State         `json:"state,omitempty"`
	Selection *SelectionText `json:"selection,omitempty"`
}

// Outcome is what became of a document while a command waited on it, by the file
// on disk. It never holds the text.
type Outcome struct {
	Path    string `json:"path"`
	Changed bool   `json:"changed"`
	// Unreadable says the file is gone or cannot be read, so Changes is empty.
	Unreadable bool         `json:"unreadable"`
	Changes    []LineChange `json:"changes"`
}

// State is what the window shows. It names documents and never holds their text.
type State struct {
	Running bool `json:"running"`
	// Workspace is the open folder, or empty when there is none.
	Workspace string `json:"workspace"`
	// Document is the one in front, or empty when none is open.
	Document string `json:"document"`
	// Comparing holds the two documents side by side in front of it, if any are.
	Comparing []string `json:"comparing,omitempty"`
	// Line is where the caret is, or 0 when no text is in front.
	Line int `json:"line"`
	// SelectionStart and SelectionEnd are the first and last selected lines, or
	// 0 when nothing is selected.
	SelectionStart int   `json:"selectionStart"`
	SelectionEnd   int   `json:"selectionEnd"`
	Tabs           []Tab `json:"tabs"`
}

// Tab is one open document. Save is saved, edited, saving, failed or missing.
// Problem says why a failed one is, in one of the words the guide lists.
type Tab struct {
	Path    string `json:"path"`
	Active  bool   `json:"active"`
	Save    string `json:"save"`
	Problem string `json:"problem,omitempty"`
}

// SelectionText is what the reader selected, and where. Unsaved says the
// document holds edits not on disk yet, so its lines there may differ.
// OtherVersion says the text is of another version of it, shown in a comparison:
// from before it changed, or an edit recovered from an earlier run.
type SelectionText struct {
	Path      string `json:"path"`
	StartLine int    `json:"startLine"`
	EndLine   int    `json:"endLine"`
	Text      string `json:"text"`
	Unsaved   bool   `json:"unsaved"`

	OtherVersion bool `json:"otherVersion,omitempty"`
}
