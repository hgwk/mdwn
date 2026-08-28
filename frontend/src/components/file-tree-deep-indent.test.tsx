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

function show(entries: WorkspaceEntry[], depth: number) {
  return render(
    <FileTree
      entries={entries} activePath={null} favoritePaths={new Set()} depth={depth}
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
