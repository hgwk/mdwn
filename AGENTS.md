# AGENTS.md

This file owns the repository-specific instructions for MDWN.

## Product boundary

MDWN edits Markdown files in ordinary local folders. Keep disk files as the
source of truth. Do not add an app-owned document format, database, account,
sync, backlinks, graph, or plugin system without explicit approval.

## Architecture

- Filesystem and workspace behavior belongs in testable Go packages under
  `internal/`; keep Wails-specific calls at the application boundary.
- UI behavior belongs in React and TypeScript under `frontend/src/`.
- CodeMirror owns Markdown source editing and the document's bytes, which it must
  never rewrite: what the reader typed is what reaches disk. It may draw the
  Markdown as what it means, through decorations that change nothing in the
  document - `frontend/src/editor/live-preview.ts`, whose first test pins the byte
  fidelity. A byte order mark a file
  begins with is kept in its place by `leading-mark.ts`: nothing the reader does goes
  before it or removes it, and none comes into a file that had none. Whatever reads a
  document's first line by itself skips it. A document is something to
  read until the reader puts the caret somewhere in it, and then only that place shows
  its Markdown. `placed-caret.ts` alone decides this: whatever hides syntax asks it and
  has no rule of its own, and code that moves the caret for the reader gives the
  transaction a `userEvent` only when the reader asked to edit there. What hides syntax
  must keep the row it stood in where it can, so that nothing moves under a press, and must be measured against
  a large file: a caret move and a keystroke each stay inside a frame because only
  the visible range is drawn. Blocks the syntax tree does not know - math, Mermaid
  diagrams, callouts that open folded, `<details>` - are found by reading lines; they
  follow fenced code through `frontend/src/editor/fences.ts` and read the
  document again only when an edit could move one.
  `held-place.ts` holds the line being read through changes from outside, until the
  reader does anything. A drawn block gets its room from padding, never a vertical margin, which
  CodeMirror does not measure: every line below would be misplaced. A line set
  smaller than the text puts its words in `ownHeight` (`own-height.ts`): CodeMirror
  guesses the height of everything off screen by the first short line of bare text it
  meets. A diagram first met while the text flies past is drawn once it slows down
  (`scroll-rest.ts`), judged by the clock as well as a timer: getting a document ready
  for paper keeps timers waiting for seconds. HTML in a
  document is never given to the page; `html-blocks.ts` builds it again from a
  list of known tags.
- `frontend/src/editor/languages-in-html.ts` stands in for the JavaScript and CSS
  grammars inside `@codemirror/lang-html` (see `vite.config.ts`), so they load when a
  document first holds some. Whatever draws a document once, as printing does, waits
  for `languagesInHtmlRead`.
- When the system asks the app to quit, `internal/macshell/quit_darwin.m` has it wait
  for the window. Every way a quit can end must reach `QuitApplication` or
  `QuitCancelled`, or a log out is left waiting.
- There is no separate formatted view. The editor's live preview is the only
  reading surface, and pictures it draws come from the workspace through the
  Go asset handler in `workspace_images.go`, which serves image files inside
  the root and nothing else. A picture pasted into a document is written beside
  it, or in the `assets` folder there when Settings says so, as a new file by
  `SaveImage`, which never replaces one and never picks the other place itself.
- With arguments the binary is the `mdwn` command (`internal/cli`) and draws no
  window. It asks the running app over a socket (`internal/control`), which the
  frontend answers in `use-cli-commands.ts`, reading its state only when asked.
  No command edits a document, and `current` never returns a document's text. The
  guide agents read is `internal/cli/skill_text.go`; change it with the commands.
- `internal/terminal` types a reference to a document on the input line of a rex
  or tmux pane. It adds the note the reader wrote to go with it. It never presses Enter and never types a document's text: a line
  break typed into a shell runs what is there.
- `internal/recovery` keeps copies of edits whose save was stopped - a second time, where
  another program has the file open - or that have been on no disk for six seconds, of
  open documents whose file is gone, and of what was typed for one that did not open, and
  only those. It never writes to a document. `use-recovery-copies.ts` decides when a
  copy exists; `use-recovered-edits.ts` offers the ones an earlier run left. The
  text an edit began from is kept beside its copy, up to 2 MiB, so both changes can
  still be kept after a restart.
- Text that reaches an open document from anywhere but its editor goes through
  `replaceText`, so no key can land between the two. A change from outside is taken
  beside an unsaved edit only by `use-outside-beside-edit.ts`, which writes nothing
  itself. `mixed-use.test.tsx` mixes
  what the reader, another program and the disk do; run it long after changing how
  a document is saved (`MIXED_USE=1000,3000,150`). `MIXED_USE_STUCK=0`
  leaves out the drive that stops answering and the program that rests while it writes.
- `internal/versions` keeps past versions in the system's own store (NSFileVersion), told
  by each save, once it has landed, what it replaced: the reader's own text at most every ten
  minutes, a text another program wrote every time. It marks its versions and thins only
  those; others belong to the app that kept them. `main.go` turns it on, so tests leave
  nothing in the store. Restoring (`use-past-versions.ts`) saves and keeps the text of now
  first, then is an edit like any other.
- What is typed while a document the reader chose is on its way goes into a field of its
  own (`components/held-typing.tsx`) and into that document once it has an editor, never
  into the one still in front. A document another program opens waits for the reader to
  pause (`lib/reader-typing.ts`). Neither may take the field away while a syllable is
  being composed: it would be cut in two.
  One in another folder cannot wait in a tab: it waits up to `PATIENCE_MS` and is then
  refused, which has to stay under `openTime` in `internal/control`. An open that fails is
  told once the reader has paused.
  Held typing is text no document has yet: `use-held-typing.ts` makes it an edit as soon
  as the document is open, shown or not, and `typedOnTheWay` has quitting wait until
  then. What was typed for one that did not open is kept with the file's identity, never
  by path alone, and as a recovery copy under a name of its own.
- A save never replaces a document another program has open for writing: what it had
  still to write would go to the file taken away. `open_for_writing_darwin.go` in
  `internal/workspace` looks just before the exchange, and `use-file-held-elsewhere.ts`
  holds the edit until the program is done.
- `outside-review.ts` puts one change from outside back. That is the reader's own edit, so
  undo and saving treat it as one; the lines it writes are those its mark carries.
- `use-unfinished-files.ts` tells a file still being written from one that was changed.
  Whatever takes disk text into an open document without an edit goes through its
  `fromDisk`.
- A command that writes by the syntax tree goes through `onceRead`
  (`frontend/src/editor/read-through.ts`): a long document may be read only in part,
  and a list or a table cut off there is written wrongly.
- A save puts a new file in the document's place, so whatever the old one carried is
  copied in `internal/workspace/save_metadata_*.go`: permissions, access list,
  attributes, creation date, Finder's hidden flag.
- Whatever only reads the workspace and may take long - a search, a picture - goes
  through `Service.Reader()` without holding `workspaceMu`: a slow drive must never
  hold up a save. `ReadDocument` holds no lock either while it reads: a new method that
  saves, moves or removes an entry must say so in `App.changes`, or a read it overtook
  answers with the text of before. A search never opens a document that is not downloaded, and says
  how many it passed over.
- Printing draws a copy of the whole document off screen
  (`frontend/src/editor/print-document.ts`) and opens the system's dialog for it
  (`internal/printing`). It never touches the editor on screen.
  Its diagrams are drawn with the copy out of the page's layout and the window given a
  turn after each, so what is printed is the text at the press. The editors on screen are
  kept from CodeMirror's own print switch meanwhile.
- `use-conflict-on-disk.ts` keeps a question about a changed file by what the file holds
  now; the number of lines it says will go is counted from that.
- Every text the reader sees goes through `t` or `tn` (`frontend/src/lib/i18n.ts`) as a whole
  sentence in English, which is its key in `frontend/src/locales/`; add the Korean and the
  Japanese with it. `locales.test.ts` fails on one that is missing, left over or not wrapped.
  The Go side always speaks English, which classifiers and the `mdwn` command read; what
  reaches the reader is translated by `backendMessage`, so a new message there needs its words
  under `backend`. Native menus are put together by their English titles and translated last
  (`internal/macshell/language_darwin.m`). The system keeps the language chosen for the app,
  and it stays the same until the app is opened again.
- Design tokens and primitives come from the shadcn preset recorded in
  `frontend/components.json`. Do not duplicate those tokens elsewhere.
- `frontend/src/lib/shortcuts.json` is the shortcut manifest used by the
  frontend and native menu. Add or change application shortcuts there. A native
  menu item takes its key even while dimmed, so no dialog may use one of them.
- Save-location error sentinels are owned by
  `internal/workspace/workspace_state.go`; their Wails message classifier is
  `frontend/src/lib/document-save-issue.ts`. Update both with the contract test.
- Keep normal hand-written source files at or below 300 lines, following the
  workspace-level gate.

## Verification

Run `gofmt -w *.go internal`, `go test ./...`,
`go vet ./...`, `go test -race ./internal/...`,
`npm --prefix frontend test`, `npm --prefix frontend run build`, and `wails build`
before completion.

## Checking behaviour in the running app

`wails dev` also serves the app at `http://localhost:34115` with the Go
bindings live, which is the simplest way to drive the interface. It opens the native
window as well, which takes the focus of whoever is at the computer.

Two things about that harness decide whether a result means anything.

The native window and the browser tab are separate frontends over one Go
backend. They share no React state, and `EventsEmit` reaches both. A test
that emits a Wails event is therefore exercising two independent frontends,
and the one you are not looking at may act on it - a quit request emitted
from the tab has been observed quitting the app because the native window
had nothing pending. Read such results with that in mind.

Paths guarded by an unsaved-changes prompt are unreachable by scripted
steps, because autosave settles the buffer within 800ms and a menu takes
longer than that. Open a document whose file is read-only instead: the save
keeps failing, so the buffer stays dirty for as long as the check needs.
