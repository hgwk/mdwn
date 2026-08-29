// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"

const tree = [
  { name: "archive", path: "/w/archive", isDir: true, label: 0, identity: "a", children: [] },
  { name: "note.md", path: "/w/note.md", isDir: false, label: 0, identity: "n" },
] as unknown as WorkspaceEntry[]

function show() {
  return render(
    <FileTree
      entries={tree} activePath={null} favoritePaths={new Set()}
      onOpen={async () => {}} onToggleFavorite={() => {}} onRename={() => {}}
      onRenameTo={async () => {}} onTrash={() => {}} onMoveRequest={() => {}}
      onMove={async () => {}} onSetLabel={() => {}} onSetIcon={async () => {}}
      onResetIcon={() => {}} trashSupported trashDisplayName="Trash"
      ariaLabel="Workspace documents"
    />,
  )
}

const folderRow = () => screen.getByRole("treeitem", { name: /archive/ }).closest("[draggable]") as HTMLElement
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
