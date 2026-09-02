// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"

const tree = [
  { name: "archive", path: "/w/archive", isDir: true, label: 0, identity: "a", children: [] },
  {
    name: "parent", path: "/w/parent", isDir: true, label: 0, identity: "p",
    children: [{ name: "child", path: "/w/parent/child", isDir: true, label: 0, identity: "c", children: [] }],
  },
  { name: "note.md", path: "/w/note.md", isDir: false, label: 0, identity: "n" },
] as unknown as WorkspaceEntry[]

function show(onMove: (from: string, to: string, a: string, b: string) => Promise<void> = async () => {}) {
  return render(
    <FileTree
      entries={tree} activePath={null} favoritePaths={new Set()}
      onOpen={async () => {}} onToggleFavorite={() => {}} onRename={() => {}}
      onRenameTo={async () => {}} onTrash={() => {}} onMoveRequest={() => {}}
      onMove={onMove} onSetLabel={() => {}} onSetIcon={async () => {}}
      onResetIcon={() => {}} trashSupported trashDisplayName="Trash"
      ariaLabel="Workspace documents"
    />,
  )
}

const rowFor = (name: RegExp) =>
  screen.getByRole("treeitem", { name }).closest("[draggable]") as HTMLElement
const folderRow = () => rowFor(/archive/)
const ours = ["application/x-mdwn-path", "application/x-mdwn-identity"]
const dragFrom = (row: HTMLElement) =>
  fireEvent.dragStart(row, { dataTransfer: { setData: () => {}, types: ours } })
const payload = {
  types: ours,
  getData: (type: string) => (type === "application/x-mdwn-path" ? "/w/parent" : "p"),
}
const lit = (row: HTMLElement) => row.className.includes("ring-spine")

afterEach(cleanup)

/** The row lit up and said it would take the drop for anything at all - a file
    dragged in from Finder, a selection of text, an empty drag. The drop itself
    has always been careful and ignores what it does not recognise, so nothing
    was ever moved by one; what was wrong is the offer. Measured in the running
    app: dragover was accepted for an empty payload, for text/plain and for
    text/uri-list, all of which the drop then discarded without a word.

    The type is readable during dragover while the values are not, which is the
    whole reason the drag carries a custom one. */
it("does not offer to take a drag that is not one of ours", () => {
  show()
  const row = folderRow()

  const accepted = !fireEvent.dragOver(row, { dataTransfer: { types: ["Files", "text/uri-list"] } })

  expect(accepted).toBe(false)
  expect(lit(row)).toBe(false)
})

it("does not offer to take an empty drag", () => {
  show()
  const row = folderRow()

  const accepted = !fireEvent.dragOver(row, { dataTransfer: { types: [] } })

  expect(accepted).toBe(false)
  expect(lit(row)).toBe(false)
})

it("still takes a row dragged from this tree", () => {
  show()
  const row = folderRow()

  const accepted = !fireEvent.dragOver(row, {
    dataTransfer: { types: ["application/x-mdwn-path", "application/x-mdwn-identity"] },
  })

  expect(accepted).toBe(true)
  expect(lit(row)).toBe(true)
})

/** A folder cannot go inside itself or inside anything it contains, and the
    backend refuses both by name - but refusing happens after the drop, by which
    time the row has lit up and the reader has let go.

    Asserted on the row lighting up and on whether a move is attempted, not on
    whether the event was accepted. The workspace root is a drop target too, and
    accepting a folder there is right - it means moving it to the top level - so
    the event is taken by the root after the row has declined it. Measured in
    the running app, and it is why the first version of this looked broken: the
    row was declining exactly as it should and I was reading the root's answer.
    That version also guarded only the offer, so the drop still ran and still
    left the banner behind. The two have to agree. */
it("does not light up for a folder over itself, and attempts no move", async () => {
  const onMove = vi.fn(async () => {})
  show(onMove)
  const parent = rowFor(/^parent/)
  dragFrom(parent)

  fireEvent.dragOver(parent, { dataTransfer: payload })
  expect(parent.className.includes("ring-spine")).toBe(false)

  fireEvent.drop(parent, { dataTransfer: payload })
  expect(onMove).not.toHaveBeenCalled()
})

it("does not light up for a folder over its own child, and attempts no move", async () => {
  const onMove = vi.fn(async () => {})
  show(onMove)
  const parent = rowFor(/^parent/)
  // Folders arrive closed, so the child has to be on the page to be dropped on.
  fireEvent.click(screen.getByRole("treeitem", { name: /^parent/ }))
  const child = rowFor(/child/)
  dragFrom(parent)

  fireEvent.dragOver(child, { dataTransfer: payload })
  expect(child.className.includes("ring-spine")).toBe(false)

  fireEvent.drop(child, { dataTransfer: payload })
  expect(onMove).not.toHaveBeenCalled()
})

it("still takes a folder somewhere else entirely", () => {
  const onMove = vi.fn(async () => {})
  show(onMove)
  dragFrom(rowFor(/^parent/))
  const elsewhere = folderRow()

  fireEvent.dragOver(elsewhere, { dataTransfer: payload })
  expect(elsewhere.className.includes("ring-spine")).toBe(true)

  fireEvent.drop(elsewhere, { dataTransfer: payload })
  expect(onMove).toHaveBeenCalledWith("/w/parent", "/w/archive", "p", "a")
})

/** Cleared when the gesture ends, or the next drag is judged against a folder
    nobody is dragging any more. */
it("forgets what was dragged once the drag is over", () => {
  show()
  const parent = rowFor(/^parent/)
  dragFrom(parent)
  fireEvent.dragEnd(parent)

  fireEvent.dragOver(parent, { dataTransfer: payload })
  expect(parent.className.includes("ring-spine")).toBe(true)
})

/** A document is not a container, and until now it did not say so: it had no
    drop handling at all, so a drop aimed at a document row bubbled to the tree's
    own handler and the workspace root took it. Measured in the running app -
    outer/dragged-doc.md dropped onto a document three levels down inside
    outer/inner/ arrived at ./dragged-doc.md, silently, with no alert. The reader
    pointed at one place and the file went somewhere else. Folders decline what
    they cannot hold; documents decline everything. */
const nested = [
  {
    name: "parent", path: "/w/parent", isDir: true, label: 0, identity: "p",
    children: [{ name: "inside.md", path: "/w/parent/inside.md", isDir: false, label: 0, identity: "i" }],
  },
  { name: "note.md", path: "/w/note.md", isDir: false, label: 0, identity: "n" },
] as unknown as WorkspaceEntry[]

function showWithRoot(onMove: (from: string, to: string, a: string, b: string) => Promise<void>) {
  return render(
    <FileTree
      entries={nested} activePath={null} favoritePaths={new Set()}
      onOpen={async () => {}} onToggleFavorite={() => {}} onRename={() => {}}
      onRenameTo={async () => {}} onTrash={() => {}} onMoveRequest={() => {}}
      onMove={onMove} onSetLabel={() => {}} onSetIcon={async () => {}}
      onResetIcon={() => {}} trashSupported trashDisplayName="Trash"
      ariaLabel="Workspace documents" rootDropPath="/w" rootDropIdentity="w"
    />,
  )
}

const expandParent = () => fireEvent.click(screen.getByRole("treeitem", { name: /parent/ }))

const draggedNote = {
  types: ours,
  getData: (type: string) => (type === "application/x-mdwn-path" ? "/w/note.md" : "n"),
}

it("does not let the workspace root take a drop aimed at a document", () => {
  const onMove = vi.fn(async () => {})
  showWithRoot(onMove)
  expandParent()
  const target = rowFor(/inside/)

  dragFrom(rowFor(/note/))
  fireEvent.dragOver(target, { dataTransfer: draggedNote })
  fireEvent.drop(target, { dataTransfer: draggedNote })

  expect(onMove).not.toHaveBeenCalled()
})

it("does not offer a document as somewhere to drop", () => {
  showWithRoot(vi.fn(async () => {}))
  expandParent()
  const target = rowFor(/inside/)

  dragFrom(rowFor(/note/))
  const offered = fireEvent.dragOver(target, { dataTransfer: draggedNote })

  expect(offered).toBe(true)
  expect(lit(target)).toBe(false)
})

it("still lets the workspace root take a drop aimed at the tree itself", () => {
  const onMove = vi.fn(async () => {})
  showWithRoot(onMove)

  dragFrom(rowFor(/note/))
  const tree = screen.getByRole("tree")
  fireEvent.dragOver(tree, { dataTransfer: draggedNote })
  fireEvent.drop(tree, { dataTransfer: draggedNote })

  expect(onMove).toHaveBeenCalledWith("/w/note.md", "/w", "n", "w")
})
