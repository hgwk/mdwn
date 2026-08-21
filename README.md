# MDWN

MDWN is a local-first Markdown workspace for desktop. It opens an ordinary
folder, edits its Markdown files in place, and keeps the on-disk text as the
source of truth.

## Product boundary

MDWN provides a file tree, document tabs, direct Markdown editing, and a
read-only formatted preview. It does not introduce a vault format, database, account,
sync service, backlink graph, or plugin platform.

## Stack

- Wails 2 and Go for native windows and filesystem access.
- React and TypeScript for the interface.
- CodeMirror 6 for the default, literal Markdown source editor with no hidden
  syntax or coordinate-changing decorations.
- Milkdown with CommonMark and GFM presets for the optional read-only formatted view.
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
- Standard undo, redo, cut, copy, paste, select-all, and find shortcuts work in
  the editor.

MDWN opens in source mode by default, so Markdown markers remain visible. The
view button in the document footer switches the same editor area to Milkdown's
read-only formatted CommonMark/GFM preview; the selected mode is remembered.
Documents above the formatted-view safety limit stay source-only instead of
freezing the window; the UI reports the current limit when that happens.

Holding Command (Control outside macOS) by itself for 350ms shows a compact
guide containing the currently supported shortcuts; releasing it dismisses the
guide.

## Markdown file association on macOS

The packaged app declares itself as an editor for `.md` and `.markdown`. Open
the app once so Launch Services registers it, then select any Markdown file in
Finder and use **Get Info → Open with → MDWN → Change All** to make it the
default. Opening a file from Finder uses its containing folder as the workspace
and activates that document.
