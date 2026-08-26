// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"

const tree = [
  {
    name: "projects", path: "/w/projects", isDir: true, label: 0, identity: "p",
    children: [
      {
        name: "alpha", path: "/w/projects/alpha", isDir: true, label: 0, identity: "a",
        children: [{ name: "deep.md", path: "/w/projects/alpha/deep.md", isDir: false, label: 0, identity: "d" }],
      },
      { name: "near.md", path: "/w/projects/near.md", isDir: false, label: 0, identity: "n" },
    ],
  },
  { name: "top.md", path: "/w/top.md", isDir: false, label: 0, identity: "t" },
] as unknown as WorkspaceEntry[]

function show(activePath: string | null) {
  return render(
    <FileTree
      entries={tree} activePath={activePath} favoritePaths={new Set()}
      onOpen={async () => {}} onToggleFavorite={() => {}} onRename={() => {}}
      onRenameTo={async () => {}} onTrash={() => {}} onMoveRequest={() => {}}
      onMove={async () => {}} onSetLabel={() => {}} onSetIcon={async () => {}}
      onResetIcon={() => {}} trashSupported trashDisplayName="Trash"
      ariaLabel="Workspace documents"
    />,
  )
}

const rows = () => screen.getAllByRole("treeitem").map((row) => row.textContent)

afterEach(cleanup)

/** Every folder used to open itself, so a workspace arrived as one long list with
    nothing folded: measured in the running app on nine folders, twenty-six rows
    with not one of them closed. A folder is a way of not looking at what is
    inside it. */
describe("a workspace that has just been opened", () => {
  it("shows its folders closed", () => {
    show(null)

    expect(rows()).toEqual(["projects", "top"])
    expect(screen.getByRole("treeitem", { name: "projects" }).getAttribute("aria-expanded")).toBe("false")
  })

  /** Except along the way to the document in front of the reader. This tree says
      where they are, and a folded folder cannot: the row would simply not be
      drawn. */
  it("opens only the folders on the way to the open document", () => {
    show("/w/projects/alpha/deep.md")

    expect(rows()).toEqual(["projects", "alpha", "deep", "near", "top"])
  })

  it("leaves a folder beside that path closed", () => {
    show("/w/projects/near.md")

    expect(rows()).toEqual(["projects", "alpha", "near", "top"])
    expect(screen.getByRole("treeitem", { name: "alpha" }).getAttribute("aria-expanded")).toBe("false")
  })
})
