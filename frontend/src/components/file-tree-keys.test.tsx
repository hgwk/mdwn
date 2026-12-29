// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"

const entry = (name: string, path: string, isDir = false, children?: WorkspaceEntry[], identity = `identity:${path}`) =>
  ({ name, path, isDir, children, identity }) as WorkspaceEntry

describe("the tree by keyboard", () => {
  afterEach(cleanup)

  const props = {
    activePath: null,
    favoritePaths: new Set<string>(),
    onOpen: async () => {},
    onToggleFavorite: () => {},
    onRename: () => {},
    onRenameTo: async () => {},
    onTrash: () => {},
    onMoveRequest: () => {},
    onMove: async () => {},
    onSetLabel: () => {},
    onSetIcon: async () => {},
    onResetIcon: () => {},
    trashSupported: true,
    trashDisplayName: "Trash",
  }

  /** Every row was its own tab stop: measured in the running app as 62 of the
      window's 68 for 61 documents, so a real workspace puts thousands of stops
      between the sidebar and the editor. The tab strip already solves this with a
      roving tabIndex and arrow keys; the tree now does the same. */
  const flat = [entry("first.md", "/first.md"), entry("second.md", "/second.md"), entry("third.md", "/third.md")]

  it("is a single tab stop, on the active row", () => {
    render(<FileTree entries={flat} {...props} activePath="/second.md" />)

    const rows = screen.getAllByRole("treeitem")
    expect(rows.map((row) => row.tabIndex)).toEqual([-1, 0, -1])
  })

  it("falls back to the first row when nothing in this tree is active", () => {
    render(<FileTree entries={flat} {...props} />)

    expect(screen.getAllByRole("treeitem").map((row) => row.tabIndex)).toEqual([0, -1, -1])
  })

  it("moves focus with the arrow keys and jumps with Home and End", () => {
    render(<FileTree entries={flat} {...props} />)
    const rows = screen.getAllByRole("treeitem")
    rows[0].focus()

    fireEvent.keyDown(rows[0], { key: "ArrowDown" })
    expect(document.activeElement).toBe(rows[1])

    fireEvent.keyDown(rows[1], { key: "ArrowDown" })
    expect(document.activeElement).toBe(rows[2])

    fireEvent.keyDown(rows[2], { key: "ArrowDown" })
    expect(document.activeElement).toBe(rows[2])

    fireEvent.keyDown(rows[2], { key: "ArrowUp" })
    expect(document.activeElement).toBe(rows[1])

    fireEvent.keyDown(rows[1], { key: "End" })
    expect(document.activeElement).toBe(rows[2])

    fireEvent.keyDown(rows[2], { key: "Home" })
    expect(document.activeElement).toBe(rows[0])
  })

  it("walks into and out of an expanded folder in visual order", () => {
    render(<FileTree entries={[entry("folder", "/folder", true, [entry("inner.md", "/folder/inner.md")]), entry("after.md", "/after.md")]} {...props} />)
    fireEvent.click(screen.getByRole("treeitem", { name: /folder/ }))
    const rows = screen.getAllByRole("treeitem")
    expect(rows.map((row) => row.textContent)).toEqual(["folder", "inner", "after"])
    rows[0].focus()

    fireEvent.keyDown(rows[0], { key: "ArrowDown" })
    expect(document.activeElement).toBe(rows[1])

    fireEvent.keyDown(rows[1], { key: "ArrowDown" })
    expect(document.activeElement).toBe(rows[2])
  })

  /** The row menu holds the only way to favourite, colour, rename, move or trash
      an entry, and it opens on a contextmenu event. The app binds no key for it,
      so it depends entirely on the platform synthesising one: measured in the
      running app, the Menu key does open it - and Apple keyboards have no Menu
      key, while Shift+F10, the cross-platform convention, produced nothing. On
      macOS those five actions were mouse-only. */
  it("opens the row menu from the keyboard", () => {
    render(<FileTree entries={[entry("note.md", "/note.md")]} {...props} />)
    const row = screen.getByRole("treeitem")
    const opened: string[] = []
    row.closest("[draggable]")!.addEventListener("contextmenu", () => opened.push("contextmenu"))

    fireEvent.keyDown(row, { key: "F10", shiftKey: true })
    expect(opened).toEqual(["contextmenu"])

    fireEvent.keyDown(row, { key: "ContextMenu" })
    expect(opened).toEqual(["contextmenu", "contextmenu"])
  })

  it("leaves other keys to the browser", () => {
    render(<FileTree entries={[entry("note.md", "/note.md")]} {...props} />)
    const row = screen.getByRole("treeitem")
    const opened: string[] = []
    row.closest("[draggable]")!.addEventListener("contextmenu", () => opened.push("contextmenu"))

    fireEvent.keyDown(row, { key: "F10" })
    fireEvent.keyDown(row, { key: "Enter" })
    expect(opened).toEqual([])
  })
})
