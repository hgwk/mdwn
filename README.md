# MDWN

MDWN is a local-first Markdown workspace for desktop. It opens an ordinary
folder, edits its Markdown files in place, and keeps the on-disk text as the
source of truth.

## Product boundary

MDWN provides a file tree, document tabs, and one editing surface that draws
the Markdown as what it means while you write it. It does not introduce a vault format, database, account,
sync service, backlink graph, or plugin platform.

## Stack

- Wails 2 and Go for native windows and filesystem access.
- React and TypeScript for the interface.
- CodeMirror 6 for the Markdown editor, with a live preview drawn over the
  text by decorations that never change its bytes.
- shadcn/ui preset `buFz1vc` for design tokens and UI primitives.
- IBM Plex Sans for the interface and documents, and Plex Mono for source code.

Wails 2 is intentional: Wails 3 is still beta as of this repository's
creation. Services under `internal/` do not depend on Wails so a later shell
migration stays contained.

## Development

Requirements: Go 1.25+, Node.js 22+, npm, and Wails 2.15+.

```sh
npm --prefix frontend install
wails dev
```

Verification:

```sh
gofmt -w app.go main.go internal/workspace/*.go
go test ./...
go vet ./...
go test -race ./internal/workspace
npm --prefix frontend test
npm --prefix frontend run build
wails build
```

Generated bindings under `frontend/wailsjs/` are refreshed with
`wails generate module` after changing bound Go methods.

## Appearance

MDWN follows the system light or dark setting. The control in the sidebar
footer cycles system, light, and dark; a manual choice is remembered in
`localStorage` under `mdwn.theme`.

The palette is monotone on a single cool hue. Chrome (sidebar, toolbar, find
panel) sits a shade behind the editor canvas so the document reads as a sheet
in the window, and one ink stroke marks whatever is active: the open file in
the tree, its tab, and the save state. Errors are the only thing allowed to
carry colour.

On macOS the window uses `TitleBarHiddenInset`, so the workspace button shares
the title row with the traffic lights while reserving 88 pixels to their left.
That row drags the window between interactive controls, and its tooltips open
downward so they never cover the native buttons.

## Favorites

Use the star shown on a file or folder row to add it to the Favorites section
at the top of the sidebar. Favorites are stored per workspace as path-only UI
preferences; Markdown files and folders are never modified.

Right-click a file or folder name to add or remove it from Favorites, or choose
**Rename…**. Double-clicking a name opens the same rename dialog. Renaming a
folder remaps open tabs and Favorites for all of its descendants; existing
items are never overwritten.

Drag a file or folder onto another folder to move it, or drop it on the Files
section to move it to the workspace root. The header has separate controls for
new documents and new folders. Destructive actions always require confirmation
and are shown only when the operating system provides a recoverable Trash.

On macOS, **Assign Color** in the row context menu reads and writes the Finder
label through the native file resource API. The same color appears as the row's
edge and text color in MDWN. Folder context menus can also set an image as the
Finder custom icon or restore the default icon.

Drag the sidebar's right edge to resize it between 196 and 420 pixels. The
width is remembered across launches; the focused separator also responds to
the left and right arrow keys.

## Keyboard shortcuts

MDWN follows platform conventions (`Command` on macOS, `Control` elsewhere).
The in-app guide is generated from
[`frontend/src/lib/shortcuts.json`](frontend/src/lib/shortcuts.json), the same
manifest used by the window listener and native File menu.

- `Cmd+Q`: quit on macOS through the native app menu
- `Cmd+Shift+O` (View → Go to Heading…): in the source view, go to any heading
  in the document by typing part of it; with nothing typed it lists every
  heading in order.
- `Cmd+Shift+F`: Search in Files - every line in the workspace that holds the
  words typed, with its document and line. Enter opens the document at that
  line. Case is ignored; a search stops after 200 matches and says so.
- `Cmd+P`: Quick Open - type part of a document's name or folder and press
  Enter to open it. Matching ignores case and takes the characters in order.
- Standard undo, redo, cut, copy, paste, select-all, and find shortcuts work in
  the editor.
- `Cmd+B` and `Cmd+I` toggle bold and italic around the selection, and `Cmd+K`
  makes it a link. `Cmd+L` turns each selected line into a task (`- [ ]`) or
  checks and unchecks it. Each is an ordinary edit of the selected text.
- Off the caret's line, a task's `- [ ]` is drawn as a checkbox; pressing it
  changes only the character inside the box.
- Pasting a web or mail address over selected words makes them a link to it.
- Typing a bracket, backtick, quote or emphasis mark over selected text wraps
  the text in it. MDWN does not close a bracket on its own as it is opened,
  because that would write a character you did not type.

The document footer shows the word and character count. Markdown marks such as
heading hashes and list dashes are not counted as words.

There is one view of a document, as in Obsidian's live preview. Every line but
the one being written is drawn as what it means - headings, emphasis, links,
tasks as checkboxes, bullets, quotes, rules, code blocks, tables, and pictures the
document embeds from the workspace or the web - and the line with the caret
shows its Markdown, so what is being written can always be read. Pressing a
link follows it: a heading in the document, another Markdown document in the
workspace, or a web or mail address. On the line being written, Cmd-click
(Ctrl-click elsewhere) follows it instead.

What another program changes on disk shows without asking: an open document
with no unsaved edit takes the new text within a couple of seconds, and files
added, renamed or removed in the folder appear in the tree. A document with an
unsaved edit is left alone; its save stops at the changed file and asks which
version to keep.

Holding Command (Control outside macOS) by itself for 350ms shows a compact
guide containing the currently supported shortcuts; releasing it dismisses the
guide.

## Markdown file association on macOS

The packaged app declares itself as an editor for `.md` and `.markdown`. Open
the app once so Launch Services registers it, then select any Markdown file in
Finder and use **Get Info → Open with → MDWN → Change All** to make it the
default. Opening a file from Finder uses its containing folder as the workspace
and activates that document.
