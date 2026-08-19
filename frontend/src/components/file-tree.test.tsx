// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"

const entry = (name: string, path: string, isDir = false, children?: WorkspaceEntry[]) =>
  ({ name, path, isDir, children }) as WorkspaceEntry

describe("FileTree", () => {
  afterEach(cleanup)

  it("gives every row its full name, because deep rows are truncated", () => {
    render(
      <FileTree
        entries={[entry("a-very-long-folder-name", "/a", true, [entry("a-very-long-document-name.md", "/a/b")])]}
        activePath={null}
        favoritePaths={new Set()}
        onOpen={async () => {}}
        onToggleFavorite={() => {}}
        onRename={() => {}}
        onTrash={() => {}}
        onMove={async () => {}}
        onSetLabel={() => {}}
        onChooseIcon={() => {}}
        onResetIcon={() => {}}
        trashSupported={true}
        trashDisplayName="Trash"
      />,
    )

    expect(screen.getByText("a-very-long-folder-name").title).toBe("a-very-long-folder-name")
    expect(screen.getByText("a-very-long-document-name").title).toBe("a-very-long-document-name.md")
  })
})
