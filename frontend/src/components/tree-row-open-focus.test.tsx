// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { FileTree } from "@/components/file-tree"
import { readerAskedToBeInTheDocument } from "@/components/tree-row-focus"
import type { WorkspaceEntry } from "@/types"

const entries = [
  { name: "alpha.md", path: "/w/alpha.md", isDir: false, label: 0, identity: "a" },
  { name: "beta.md", path: "/w/beta.md", isDir: false, label: 0, identity: "b" },
] as unknown as WorkspaceEntry[]

function show(activePath: string | null) {
  return render(
    <FileTree
      entries={entries} activePath={activePath} favoritePaths={new Set()}
      onOpen={async () => {}} onToggleFavorite={() => {}} onRename={() => {}}
      onRenameTo={async () => {}} onTrash={() => {}} onMoveRequest={() => {}}
      onMove={async () => {}} onSetLabel={() => {}} onSetIcon={async () => {}}
      onResetIcon={() => {}} trashSupported trashDisplayName="Trash"
      ariaLabel="Workspace documents"
    />,
  )
}

afterEach(() => {
  cleanup()
  // Leave nothing behind for the next test, which is the whole point below.
  readerAskedToBeInTheDocument()
})

/** The arriving pane takes the focus only when nothing holds it, so a control
    that swaps the pane keeps its own. That rule would also leave a reader behind
    in the tree when they pressed Enter to open something, which is the one time
    they did ask to be moved - so the row says so. */
describe("what a row promises when it is pressed", () => {
  it("asks for the document when Enter opens one", () => {
    show("/w/alpha.md")

    fireEvent.keyDown(screen.getByRole("treeitem", { name: /beta/ }), { key: "Enter" })

    expect(readerAskedToBeInTheDocument()).toBe(true)
  })

  /** Nothing is built for the row already in front of the reader, so nothing
      consumes the word - and it would wait for whichever pane mounts next, a
      view switch minutes later, and let that one take the focus off the control
      that asked for it. */
  it("promises nothing for the document already in front of the reader", () => {
    show("/w/alpha.md")

    fireEvent.keyDown(screen.getByRole("treeitem", { name: /alpha/ }), { key: "Enter" })

    expect(readerAskedToBeInTheDocument()).toBe(false)
  })

  it("promises nothing for a key that does not open anything", () => {
    show("/w/alpha.md")

    fireEvent.keyDown(screen.getByRole("treeitem", { name: /beta/ }), { key: "ArrowDown" })

    expect(readerAskedToBeInTheDocument()).toBe(false)
  })

  // Read once and gone, so a second pane cannot claim the same promise.
  it("is spent by whoever reads it first", () => {
    show("/w/alpha.md")
    fireEvent.keyDown(screen.getByRole("treeitem", { name: /beta/ }), { key: "Enter" })

    expect(readerAskedToBeInTheDocument()).toBe(true)
    expect(readerAskedToBeInTheDocument()).toBe(false)
  })
})
