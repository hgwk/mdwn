// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"

const file = [
  { name: "leaf.md", path: "/w/leaf.md", isDir: false, label: 0, identity: "l" },
] as unknown as WorkspaceEntry[]

const folder = [
  { name: "folder", path: "/w/folder", isDir: true, label: 0, identity: "f", children: [] },
] as unknown as WorkspaceEntry[]

function show(entries: WorkspaceEntry[], depth: number, width?: number) {
  return render(
    <FileTree
      entries={entries} activePath={null} favoritePaths={new Set()} depth={depth} sidebarWidth={width}
      onOpen={async () => {}} onToggleFavorite={() => {}} onRename={() => {}}
      onRenameTo={async () => {}} onTrash={() => {}} onMoveRequest={() => {}}
      onMove={async () => {}} onSetLabel={() => {}} onSetIcon={async () => {}}
      onResetIcon={() => {}} trashSupported trashDisplayName="Trash"
      ariaLabel="Workspace documents"
    />,
  )
}

const indentOf = () => parseFloat(screen.getByRole("treeitem").style.paddingInlineStart)

afterEach(cleanup)

/** The sidebar is a fixed 256 pixels, so an indent that keeps stepping right
    eventually eats the row it is indenting. Measured in the running app on a
    chain of sixteen folders: at level fourteen the name span was five pixels
    wide, at level fifteen it was zero, and that folder could not be opened
    because there was nothing left to press. Rows stop stepping once the name
    column reaches its floor, so no row is ever a bare arrow. */
const nameFloor = 96
const sidebar = 256

it("never indents a document past the width its name needs", () => {
  show(file, 40)
  expect(sidebar - indentOf()).toBeGreaterThanOrEqual(nameFloor)
})

it("never indents a folder past the width its name needs", () => {
  show(folder, 40)
  expect(sidebar - indentOf()).toBeGreaterThanOrEqual(nameFloor)
})

it("still steps right at the depths a reader actually has", () => {
  show(file, 2)
  const near = indentOf()
  cleanup()
  show(file, 3)
  expect(indentOf()).toBeGreaterThan(near)
})

/** The floor was measured against a hardcoded 256, and the sidebar is resizable
    - 196 to 420, and the width is remembered. Read out of the running app's own
    storage: this reader has it at 420. So the clamp was wrong at both ends. At
    420 it stopped six levels earlier than there was room for, in a sidebar
    widened to see deeper structure. At 196 it was worse: still allowing eight
    levels of indent, which leaves 38 pixels for the name - under the floor this
    was written to protect, which is the failure it was supposed to prevent. */
it("keeps the name column at the narrowest the sidebar goes", () => {
  const narrow = 196
  show(file, 40, narrow)

  expect(narrow - indentOf()).toBeGreaterThanOrEqual(nameFloor)
})

it("allows a deeper indent when the sidebar has been widened", () => {
  show(file, 40, 196)
  const atNarrow = indentOf()
  cleanup()
  show(file, 40, 420)

  expect(indentOf()).toBeGreaterThan(atNarrow)
})

it("still stops before the floor at the widest the sidebar goes", () => {
  const wide = 420
  show(file, 40, wide)

  expect(wide - indentOf()).toBeGreaterThanOrEqual(nameFloor)
})
