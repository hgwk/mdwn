// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"

const tree: WorkspaceEntry[] = [
  {
    name: "projects", path: "/w/projects", isDir: true, label: 0, identity: "projects-id",
    children: [{ name: "deep.md", path: "/w/projects/deep.md", isDir: false, label: 0, identity: "deep-id" } as WorkspaceEntry],
  } as WorkspaceEntry,
  { name: "root.md", path: "/w/root.md", isDir: false, label: 0, identity: "root-id" } as WorkspaceEntry,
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
  ariaLabel: "Workspace documents",
}

const row = (name: string) => screen.getByText(name).closest<HTMLElement>("[data-tree-row]")!

/** Measured in the app: move a document into a folder the reader had collapsed
    and the footer reads "projects › alpha › root.md", the tab reads "root", and
    the tree draws no row for it at all. The reader performed the move and the
    result was nowhere to be seen. */
describe("the folder holding the open document", () => {
  afterEach(cleanup)

  it("opens when the reader moves to a document inside it", () => {
    const view = render(<FileTree {...handlers} entries={tree} activePath="/w/root.md" />)
    expect(screen.queryByText("deep")).toBeNull()

    view.rerender(<FileTree {...handlers} entries={tree} activePath="/w/projects/deep.md" />)

    expect(row("deep")).toBeTruthy()
    expect(row("projects").getAttribute("aria-expanded")).toBe("true")
  })

  /** Opening one does not open the rest. */
  it("leaves a folder holding nothing of interest as the reader left it", () => {
    render(<FileTree {...handlers} entries={tree} activePath="/w/root.md" />)
    fireEvent.click(row("projects"))
    fireEvent.click(row("projects"))

    expect(row("projects").getAttribute("aria-expanded")).toBe("false")
  })

  /** Revealing is not a veto. */
  it("stays closed if the reader closes it again", () => {
    render(<FileTree {...handlers} entries={tree} activePath="/w/projects/deep.md" />)

    fireEvent.click(row("projects"))

    expect(row("projects").getAttribute("aria-expanded")).toBe("false")
    expect(screen.queryByText("deep")).toBeNull()
  })

  it("reveals again when a different active document is selected inside it", () => {
    const nested = [{
      ...tree[0],
      children: [
        ...(tree[0].children ?? []),
        { name: "other.md", path: "/w/projects/other.md", isDir: false, label: 0, identity: "other-id" } as WorkspaceEntry,
      ],
    }, tree[1]] as WorkspaceEntry[]
    const view = render(<FileTree {...handlers} entries={nested} activePath="/w/projects/deep.md" />)
    fireEvent.click(row("projects"))
    expect(screen.queryByText("deep")).toBeNull()

    view.rerender(<FileTree {...handlers} entries={nested} activePath="/w/projects/other.md" />)

    expect(row("other")).toBeTruthy()
    expect(row("projects").getAttribute("aria-expanded")).toBe("true")
  })

  /** The Favorites tree is the only caller that starts its folders closed, and it
      does that so starring a folder does not draw its subtree twice. It is a list
      of shortcuts, not a view of where things are, so it does not reveal. */
  it("does not reveal in a tree whose folders start closed", () => {
    render(<FileTree {...handlers} entries={tree} activePath="/w/projects/deep.md" collapsed />)

    expect(screen.queryByText("deep")).toBeNull()
    expect(row("projects").getAttribute("aria-expanded")).toBe("false")
  })
})
