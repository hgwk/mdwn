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
- CodeMirror owns literal Markdown source editing and must not hide syntax or
  add coordinate-changing decorations. Milkdown owns the optional read-only
  CommonMark/GFM preview. Do not add a hand-written hybrid live-preview layer.
- Design tokens and primitives come from the shadcn preset recorded in
  `frontend/components.json`. Do not duplicate those tokens elsewhere.
- `frontend/src/lib/shortcuts.json` is the shortcut manifest used by the
  frontend and native menu. Add or change application shortcuts there.
- Save-location error sentinels are owned by
  `internal/workspace/workspace_state.go`; their Wails message classifier is
  `frontend/src/lib/document-save-issue.ts`. Update both with the contract test.
- Keep normal hand-written source files at or below 300 lines, following the
  workspace-level gate.

## Verification

Run `gofmt -w app.go main.go internal/workspace/*.go`, `go test ./...`,
`go vet ./...`, `go test -race ./internal/workspace`,
`npm --prefix frontend test`, `npm --prefix frontend run build`, and `wails build`
before completion.

## Checking behaviour in the running app

`wails dev` also serves the app at `http://localhost:34115` with the Go
bindings live, which is the only practical way to drive the interface: the
native window cannot be scripted without accessibility permission.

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
