package workspace

type Entry struct {
	Name     string `json:"name"`
	Path     string `json:"path"`
	Relative string `json:"relative"`
	IsDir    bool   `json:"isDir"`
	Label    int    `json:"label"`
	Identity string `json:"identity,omitempty"`
	// Created is when the entry was made, in nanoseconds, where the system says.
	// With the identity it tells an entry moved from a new one that was given a
	// deleted entry's identity.
	Created string `json:"created,omitempty"`
	// Modified is when a document's text last changed, in milliseconds. A folder
	// has none: its own time says only that an entry came or went.
	Modified int64 `json:"modified,omitempty"`
	// Outside is set on a document another program changed or made since the
	// folder was opened, and is different for each such change.
	Outside  string  `json:"outside,omitempty"`
	Children []Entry `json:"children,omitempty"`
	stamp    documentStamp
}

type Snapshot struct {
	Name     string  `json:"name"`
	Path     string  `json:"path"`
	Tree     []Entry `json:"tree"`
	Identity string  `json:"identity,omitempty"`
	// SkippedLinks counts the symbolic links the scan passed over anywhere in
	// this workspace. They are deliberately neither displayed nor followed, and
	// without a count nothing could tell the reader that a file they can see in
	// Finder is missing here on purpose.
	SkippedLinks int `json:"skippedLinks,omitempty"`
	// UnreadableFolders counts the folders the scan could not read anywhere in
	// this workspace. One of them is deliberately not allowed to fail the whole
	// scan, and without a count the row it left behind is indistinguishable from
	// an empty folder - the same reason SkippedLinks exists, except that this is
	// not on purpose.
	UnreadableFolders int `json:"unreadableFolders,omitempty"`
	// SkippedEntries counts the entries that are neither a real file nor a real
	// folder - a named pipe, a socket, a device. A pipe called pipe.md is a
	// Markdown document by its name and nothing like one underneath, and the
	// scan opens every document it lists: opening a pipe waits for a writer, so
	// one in a workspace stopped that workspace opening at all. Counted apart
	// from the symbolic links because a pipe is not a link.
	SkippedEntries int `json:"skippedEntries,omitempty"`
}

type OpenedWorkspace struct {
	Workspace         Snapshot `json:"workspace"`
	WorkspaceIdentity string   `json:"workspaceIdentity"`
}

type Document struct {
	Path     string `json:"path"`
	Name     string `json:"name"`
	Content  string `json:"content"`
	Version  string `json:"version"`
	ReadOnly bool   `json:"readOnly"`
	Identity string `json:"identity,omitempty"`
}

type OpenedFile struct {
	Workspace         Snapshot `json:"workspace"`
	Document          Document `json:"document"`
	WorkspaceIdentity string   `json:"workspaceIdentity"`
	DocumentIdentity  string   `json:"documentIdentity"`
}

type RenameResult struct {
	Workspace Snapshot `json:"workspace"`
	OldPath   string   `json:"oldPath"`
	NewPath   string   `json:"newPath"`
	IsDir     bool     `json:"isDir"`
	Applied   bool     `json:"applied"`
	Warning   string   `json:"warning,omitempty"`
}

type CreateFolderResult struct {
	Workspace Snapshot `json:"workspace"`
	Path      string   `json:"path"`
	Identity  string   `json:"identity,omitempty"`
	Applied   bool     `json:"applied"`
	Warning   string   `json:"warning,omitempty"`
}

type DocumentMutationResult struct {
	Workspace Snapshot `json:"workspace"`
	Document  Document `json:"document"`
	Identity  string   `json:"identity,omitempty"`
	Applied   bool     `json:"applied"`
	Warning   string   `json:"warning,omitempty"`
}

type TrashResult struct {
	Workspace Snapshot `json:"workspace"`
	Path      string   `json:"path"`
	IsDir     bool     `json:"isDir"`
	Applied   bool     `json:"applied"`
	Warning   string   `json:"warning,omitempty"`
}

type EntryMutationResult struct {
	Workspace Snapshot `json:"workspace"`
	Path      string   `json:"path"`
	Applied   bool     `json:"applied"`
	Warning   string   `json:"warning,omitempty"`
}

type TrashSupport struct {
	Supported   bool   `json:"supported"`
	Platform    string `json:"platform"`
	DisplayName string `json:"displayName"`
	Recoverable bool   `json:"recoverable"`
	Reason      string `json:"reason,omitempty"`
}
