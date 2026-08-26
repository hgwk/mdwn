// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"

function folder(name: string, identity: string, children: WorkspaceEntry[]): WorkspaceEntry {
  return { name, path: `/w/${name}`, isDir: true, label: 0, identity, children } as WorkspaceEntry
}
function file(name: string, parent: string): WorkspaceEntry {
  return { name, path: `/w/${parent}/${name}`, isDir: false, label: 0, identity: `${name}-id` } as WorkspaceEntry
}

const handlers = {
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
  ariaLabel: "Workspace documents",
}

function show(entries: WorkspaceEntry[]) {
  return render(<FileTree {...handlers} entries={entries} />)
}

const row = (name: string) => screen.getByText(name).closest<HTMLElement>("[data-tree-row]")!

/** Whether a folder is open is state held by its row, so it survives only as long
    as the row does. Keyed on the path, renaming a folder replaced the row for it
    and for everything under it: measured in the app, a "notes" three levels down
    lost the state the reader had put it in when its grandparent was renamed,
    along with the whole subtree. A folder's identity is its device and inode, which a rename does not
    change - and unlike a document's, it is not rewritten by a save, because a
    save renames a new file into place beside the directory rather than replacing
    it. */
describe("a folder the reader opened", () => {
  afterEach(cleanup)

  it("stays open when it is renamed", () => {
    const tree = show([folder("projects", "projects-id", [file("deep.md", "projects")])])
    fireEvent.click(row("projects"))
    expect(row("projects").getAttribute("aria-expanded")).toBe("true")

    tree.rerender(<FileTree {...handlers} entries={[folder("work", "projects-id", [file("deep.md", "work")])]} />)

    expect(row("work").getAttribute("aria-expanded")).toBe("true")
  })

  it("stays open when a folder above it is renamed", () => {
    const nested = (top: string) => folder(top, "top-id", [
      { name: "notes", path: `/w/${top}/notes`, isDir: true, label: 0, identity: "notes-id",
        children: [file("deep.md", `${top}/notes`)] } as WorkspaceEntry,
    ])
    const tree = show([nested("projects")])
    fireEvent.click(row("projects"))
    fireEvent.click(row("notes"))
    expect(row("notes").getAttribute("aria-expanded")).toBe("true")

    tree.rerender(<FileTree {...handlers} entries={[nested("work")]} />)

    expect(row("notes").getAttribute("aria-expanded")).toBe("true")
  })

  /** A different folder must not inherit the state, or creating a folder where an
      opened one used to be would come up opened for no reason. */
  it("does not pass its state to a different folder with the same name", () => {
    const tree = show([folder("projects", "projects-id", [file("deep.md", "projects")])])
    fireEvent.click(row("projects"))

    tree.rerender(<FileTree {...handlers} entries={[folder("projects", "recreated-id", [file("deep.md", "projects")])]} />)

    expect(row("projects").getAttribute("aria-expanded")).toBe("false")
  })
})
