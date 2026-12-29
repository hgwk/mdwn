// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"

afterEach(cleanup)

const entry = (name: string, label: number, isDir = false) =>
  ({ name, path: `/w/${name}`, isDir, label, identity: name, children: [] }) as unknown as WorkspaceEntry

it("says what the star and the colour bar on a row show", () => {
  render(
    <FileTree
      entries={[entry("both.md", 6), entry("starred", 0, true), entry("blue", 4, true), entry("plain.md", 0)]}
      activePath={null} favoritePaths={new Set(["/w/both.md", "/w/starred"])}
      onOpen={async () => {}} onToggleFavorite={() => {}} onRename={() => {}}
      onRenameTo={async () => {}} onTrash={() => {}} onMoveRequest={() => {}}
      onMove={async () => {}} onSetLabel={() => {}} onSetIcon={async () => {}}
      onResetIcon={() => {}} trashSupported trashDisplayName="Trash" ariaLabel="Workspace documents"
    />,
  )
  for (const name of ["both, Favorite, Red label", "starred, Favorite", "blue, Blue label", "plain"]) {
    expect(screen.getByRole("treeitem", { name })).toBeTruthy()
  }
})
