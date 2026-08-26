// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"

const tree: WorkspaceEntry[] = [
  {
    name: "folder", path: "/w/folder", isDir: true, label: 0, identity: "folder-id",
    children: [{ name: "inner.md", path: "/w/folder/inner.md", isDir: false, label: 0, identity: "inner-id" } as WorkspaceEntry],
  } as WorkspaceEntry,
  { name: "note.md", path: "/w/note.md", isDir: false, label: 0, identity: "note-id" } as WorkspaceEntry,
]

const handlers = {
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

const row = (name: string) => screen.getByText(name).closest<HTMLElement>("[data-tree-row]")!

/** The sidebar already behaves as a tree - one tab stop for the whole thing,
    arrow keys between rows, Shift+F10 for a row's menu - and the nesting is in
    the DOM, carried visually by the indent. It was not in the accessibility tree:
    read in the running app, "folder" expanded, then "inner", then "note", all as
    sibling buttons in a navigation landmark, so a reader who cannot see the
    indent could not tell that inner is inside folder. */
describe("what the sidebar tells assistive technology", () => {
  afterEach(cleanup)

  it("is a tree, by its given name", () => {
    render(<FileTree {...handlers} entries={tree} activePath={null} ariaLabel="Workspace documents" />)

    expect(screen.getByRole("tree", { name: "Workspace documents" })).toBeTruthy()
  })

  it("puts a document inside the folder that holds it, one level deeper", () => {
    render(<FileTree {...handlers} entries={tree} activePath={null} ariaLabel="Workspace documents" />)
    fireEvent.click(row("folder"))

    expect(row("folder").getAttribute("role")).toBe("treeitem")
    expect(row("folder").getAttribute("aria-level")).toBe("1")
    expect(row("inner").getAttribute("aria-level")).toBe("2")
    expect(row("note").getAttribute("aria-level")).toBe("1")
    expect(row("inner").closest("[role=group]")).toBeTruthy()
    expect(row("note").closest("[role=group]")).toBeNull()
  })

  it("says which document is the open one", () => {
    render(<FileTree {...handlers} entries={tree} activePath="/w/note.md" ariaLabel="Workspace documents" />)
    fireEvent.click(row("folder"))

    expect(row("note").getAttribute("aria-selected")).toBe("true")
    expect(row("inner").getAttribute("aria-selected")).toBe("false")
  })

  it("still says whether a folder is open", () => {
    render(<FileTree {...handlers} entries={tree} activePath={null} ariaLabel="Workspace documents" />)

    expect(row("folder").getAttribute("aria-expanded")).toBe("false")
    fireEvent.click(row("folder"))
    expect(row("folder").getAttribute("aria-expanded")).toBe("true")
  })

  it("keeps a collapsed folder reachable when it contains the active document", () => {
    render(<FileTree {...handlers} entries={tree} activePath="/w/folder/inner.md" ariaLabel="Workspace documents" collapsed />)

    expect(screen.queryByText("inner")).toBeNull()
    expect(row("folder").tabIndex).toBe(0)
    expect(row("note").tabIndex).toBe(-1)
  })

  it("uses the tree's horizontal arrows to expand, enter, collapse, and return", () => {
    render(<FileTree {...handlers} entries={tree} activePath={null} ariaLabel="Workspace documents" collapsed />)
    const folder = row("folder")
    folder.focus()

    fireEvent.keyDown(folder, { key: "ArrowRight" })
    expect(folder.getAttribute("aria-expanded")).toBe("true")
    const inner = row("inner")
    fireEvent.keyDown(folder, { key: "ArrowRight" })
    expect(document.activeElement).toBe(inner)
    fireEvent.keyDown(inner, { key: "ArrowLeft" })
    expect(document.activeElement).toBe(folder)
    fireEvent.keyDown(folder, { key: "ArrowLeft" })
    expect(folder.getAttribute("aria-expanded")).toBe("false")
  })

  it("names a row's action menu for the entry it belongs to", () => {
    render(<FileTree {...handlers} entries={tree} activePath={null} ariaLabel="Workspace documents" />)

    fireEvent.contextMenu(row("note").closest("[draggable]")!)

    expect(screen.getByRole("menu", { name: "Actions for note.md" })).toBeTruthy()
  })
})
