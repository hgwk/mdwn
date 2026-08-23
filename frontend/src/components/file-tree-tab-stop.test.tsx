// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"

const entry = (name: string): WorkspaceEntry =>
  ({ name, path: `/w/${name}`, isDir: false, label: 0, identity: `${name}-id` }) as WorkspaceEntry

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

const rows = () => screen.getAllByRole("treeitem")
const tabStops = () => rows().filter((item) => item.getAttribute("tabindex") === "0").map((item) => item.textContent)

/** The whole tree is one tab stop, and the arrow keys move it by writing
    tabIndex straight onto the rows - React is not told. So when the row holding
    the stop goes away, React sees no change to make on the row it still believes
    carries it, and the tree is left with no tab stop at all: measured in the
    running app after trashing a document, all three remaining rows read -1 and
    Tab went from the sidebar toggle straight past the tree to the editor. The
    sidebar is how documents are opened. */
describe("the tree's single tab stop", () => {
  afterEach(cleanup)

  it("survives the row that held it being removed", () => {
    const view = render(
      <FileTree {...handlers} entries={[entry("a.md"), entry("b.md"), entry("c.md")]} activePath="/w/a.md" ariaLabel="Workspace documents" />,
    )
    expect(tabStops()).toEqual(["a"])

    // Move it with the keyboard, the way a reader would, which is what writes
    // tabIndex behind React's back.
    fireEvent.keyDown(rows()[0], { key: "ArrowDown" })
    expect(tabStops()).toEqual(["b"])

    view.rerender(
      <FileTree {...handlers} entries={[entry("a.md"), entry("c.md")]} activePath="/w/a.md" ariaLabel="Workspace documents" />,
    )

    expect(tabStops()).toHaveLength(1)
  })

  it("keeps exactly one when the tree is replaced wholesale", () => {
    const view = render(
      <FileTree {...handlers} entries={[entry("a.md"), entry("b.md")]} activePath="/w/a.md" ariaLabel="Workspace documents" />,
    )
    fireEvent.keyDown(rows()[0], { key: "End" })
    expect(tabStops()).toEqual(["b"])

    view.rerender(
      <FileTree {...handlers} entries={[entry("x.md"), entry("y.md")]} activePath={null} ariaLabel="Workspace documents" />,
    )

    expect(tabStops()).toHaveLength(1)
  })
})
