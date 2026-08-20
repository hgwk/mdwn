// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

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

  it("contains a rejected move at the drag-and-drop event boundary", async () => {
    const onMove = vi.fn().mockRejectedValue(new Error("the workspace already reported why the move was refused"))
    render(
      <FileTree
        entries={[entry("source.md", "/source.md"), entry("target", "/target", true, [])]}
        activePath={null}
        favoritePaths={new Set()}
        onOpen={async () => {}}
        onToggleFavorite={() => {}}
        onRename={() => {}}
        onTrash={() => {}}
        onMove={onMove}
        onSetLabel={() => {}}
        onChooseIcon={() => {}}
        onResetIcon={() => {}}
        trashSupported={true}
        trashDisplayName="Trash"
      />,
    )
    const targetRow = screen.getByText("target").closest<HTMLElement>("[draggable='true']")!

    fireEvent.drop(targetRow, {
      dataTransfer: {
        getData: (type: string) => type === "application/x-mdwn-path" ? "/source.md" : "",
      },
    })

    await waitFor(() => expect(onMove).toHaveBeenCalledWith("/source.md", "/target"))
    await Promise.resolve()
  })

  /** Starring one folder doubled the sidebar: 2002 rows and 20054 nodes became
      4003 and 40068 in the running app, because the Favorites section rendered
      the starred folder's whole subtree while the Files tree below already had
      it expanded. Collapsed by default costs no capability - the folder is still
      there to expand - and stops drawing the duplicate on every render and every
      launch. The Files tree keeps opening expanded. */
  const props = {
    activePath: null,
    favoritePaths: new Set<string>(),
    onOpen: async () => {},
    onToggleFavorite: () => {},
    onRename: () => {},
    onTrash: () => {},
    onMove: async () => {},
    onSetLabel: () => {},
    onChooseIcon: () => {},
    onResetIcon: () => {},
    trashSupported: true,
    trashDisplayName: "Trash",
  }
  const nested = [entry("folder", "/folder", true, [entry("inner.md", "/folder/inner.md"), entry("deep", "/folder/deep", true, [entry("deeper.md", "/folder/deep/deeper.md")])])]

  it("opens folders expanded by default, as the workspace tree does", () => {
    render(<FileTree entries={nested} {...props} />)

    expect(screen.getByText("inner")).toBeTruthy()
    expect(screen.getByRole("button", { name: /folder/ }).getAttribute("aria-expanded")).toBe("true")
  })

  it("starts folders collapsed when asked, so a starred folder is not a second copy", () => {
    render(<FileTree entries={nested} {...props} collapsed />)

    expect(screen.queryByText("inner")).toBeNull()
    expect(screen.queryByText("deep")).toBeNull()
    const folder = screen.getByRole("button", { name: /folder/ })
    expect(folder.getAttribute("aria-expanded")).toBe("false")

    fireEvent.click(folder)

    expect(screen.getByText("inner")).toBeTruthy()
    // A folder revealed inside a collapsed tree starts collapsed too.
    expect(screen.getByRole("button", { name: /deep/ }).getAttribute("aria-expanded")).toBe("false")
  })
})
