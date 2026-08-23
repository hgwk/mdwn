// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"

const tree: WorkspaceEntry[] = [
  { name: "folder", path: "/w/folder", isDir: true, label: 0, identity: "folder-id", children: [] } as unknown as WorkspaceEntry,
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
  onSetIconRequest: () => {},
  onResetIcon: () => {},
  trashSupported: true,
  trashDisplayName: "Trash",
}

function show() {
  return render(<FileTree {...handlers} entries={tree} activePath={null} ariaLabel="Workspace documents" />)
}

const rowFor = (name: string) => screen.getByText(name).closest<HTMLElement>("[data-tree-row]")!

/** Renaming in place replaces the row with a field, so when the field goes the
    element that had focus no longer exists. Measured in the running app: after
    Enter and after Escape the active element was <body>, so a reader who renamed
    a document by keyboard was left nowhere and had to Tab in from the top of the
    window again. The row is the thing they just acted on. */
describe("focus after renaming a row in place", () => {
  afterEach(cleanup)

  it("returns to the document row when the rename is cancelled", () => {
    show()
    fireEvent.doubleClick(rowFor("note"))
    const field = screen.getByRole("textbox", { name: "Rename note.md" })

    fireEvent.keyDown(field, { key: "Escape" })

    expect(document.activeElement).toBe(rowFor("note"))
  })

  // Committing destroys the row - it is keyed on its path - so the row cannot put
  // focus back itself. The identity survives the rename, and the tree does.
  it("returns to the renamed row when the rename is committed", async () => {
    const view = render(<FileTree {...handlers} entries={tree} activePath={null} ariaLabel="Workspace documents" onRenameTo={async () => {}} />)
    fireEvent.doubleClick(rowFor("note"))
    const field = screen.getByRole("textbox", { name: "Rename note.md" })

    fireEvent.change(field, { target: { value: "renamed.md" } })
    fireEvent.keyDown(field, { key: "Enter" })
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull())

    // The workspace answers a rename with a new tree, which is what replaces the
    // row; the identity is what finds it again.
    view.rerender(<FileTree {...handlers} entries={[tree[0], { ...tree[1], name: "renamed.md", path: "/w/renamed.md" } as WorkspaceEntry]} activePath={null} ariaLabel="Workspace documents" />)

    expect(document.activeElement).toBe(rowFor("renamed"))
  })

  it("returns to the folder row when the rename is cancelled", () => {
    show()
    fireEvent.doubleClick(rowFor("folder"))
    const field = screen.getByRole("textbox", { name: "Rename folder" })

    fireEvent.keyDown(field, { key: "Escape" })

    expect(document.activeElement).toBe(rowFor("folder"))
  })
})
