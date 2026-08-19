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
- Keep normal hand-written source files at or below 300 lines, following the
  workspace-level gate.

## Verification

Run `gofmt -w app.go main.go internal/workspace/*.go`, `go test ./...`,
`go vet ./...`, `go test -race ./internal/workspace`,
`npm --prefix frontend test`, `npm --prefix frontend run build`, and `wails build`
before completion.
