// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"

const labelled = [
  { name: "yellow.md", path: "/w/yellow.md", isDir: false, label: 3, identity: "y" },
  { name: "plain.md", path: "/w/plain.md", isDir: false, label: 0, identity: "p" },
] as unknown as WorkspaceEntry[]

function show() {
  return render(
    <FileTree
      entries={labelled} activePath={null} favoritePaths={new Set()}
      onOpen={async () => {}} onToggleFavorite={() => {}} onRename={() => {}}
      onRenameTo={async () => {}} onTrash={() => {}} onMoveRequest={() => {}}
      onMove={async () => {}} onSetLabel={() => {}} onSetIcon={async () => {}}
      onResetIcon={() => {}} trashSupported trashDisplayName="Trash"
      ariaLabel="Workspace documents"
    />,
  )
}

afterEach(cleanup)

/**
 * A Finder label marks a row; it does not colour the words.
 *
 * These seven colours are deliberately the ones macOS uses and do not follow the
 * palette, so that a red label here is the red the reader assigned in Finder. As
 * the colour of the name that made the name unreadable: measured in the running
 * app in the light theme, a yellow-labelled document's name drew at 1.61 against
 * the sidebar, and every one of the seven was under 4.5 there. Finder does not do
 * this either - it puts a coloured mark beside the name and leaves the name
 * alone, which is what the bar down the leading edge of the row already does.
 */
describe("a row wearing a Finder label", () => {
  it("does not draw its name in the label colour", () => {
    show()

    const row = screen.getByRole("treeitem", { name: /yellow/ })
    expect(row.style.color).toBe("")
  })

  it("still carries the colour as a mark on the row", () => {
    show()

    const row = screen.getByRole("treeitem", { name: /yellow/ })
    const mark = row.parentElement!.querySelector<HTMLElement>("span[style*='background']")
    expect(mark).not.toBeNull()
    expect(mark!.style.background).not.toBe("")
  })

  it("leaves an unlabelled row alone either way", () => {
    show()

    const row = screen.getByRole("treeitem", { name: /plain/ })
    expect(row.style.color).toBe("")
    expect(row.parentElement!.querySelector("span[style*='background']")).toBeNull()
  })
})
