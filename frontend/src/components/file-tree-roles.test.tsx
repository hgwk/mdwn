// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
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
  onTrash: () => {},
  onMoveRequest: () => {},
  onMove: async () => {},
  onSetLabel: () => {},
  onChooseIcon: () => {},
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

    expect(row("folder").getAttribute("role")).toBe("treeitem")
    expect(row("folder").getAttribute("aria-level")).toBe("1")
    expect(row("inner").getAttribute("aria-level")).toBe("2")
    expect(row("note").getAttribute("aria-level")).toBe("1")
    expect(row("inner").closest("[role=group]")).toBeTruthy()
    expect(row("note").closest("[role=group]")).toBeNull()
  })

  it("says which document is the open one", () => {
    render(<FileTree {...handlers} entries={tree} activePath="/w/note.md" ariaLabel="Workspace documents" />)

    expect(row("note").getAttribute("aria-selected")).toBe("true")
    expect(row("inner").getAttribute("aria-selected")).toBe("false")
  })

  it("still says whether a folder is open", () => {
    render(<FileTree {...handlers} entries={tree} activePath={null} ariaLabel="Workspace documents" />)

    expect(row("folder").getAttribute("aria-expanded")).toBe("true")
  })
})
