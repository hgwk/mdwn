// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"
import { collapseAllFolders } from "@/lib/collapse-folders"

const entry = (name: string, path: string, isDir = false, children?: WorkspaceEntry[], identity = `identity:${path}`) =>
  ({ name, path, isDir, children, identity }) as WorkspaceEntry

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
        onRenameTo={async () => {}}
        onTrash={() => {}}
        onMoveRequest={() => {}}
        onMove={async () => {}}
        onSetLabel={() => {}}
        onSetIcon={async () => {}}
        onResetIcon={() => {}}
        trashSupported={true}
        trashDisplayName="Trash"
      />,
    )

    expect(screen.getByText("a-very-long-folder-name").title).toBe("a-very-long-folder-name")
    fireEvent.click(screen.getByRole("treeitem", { name: /a-very-long-folder-name/ }))
    expect(screen.getByText("a-very-long-document-name").title).toBe("a-very-long-document-name.md")
    const rowClass = screen.getByText("a-very-long-document-name").closest("[draggable='true']")?.className
    expect(rowClass).toContain("[content-visibility:auto]")
    expect(rowClass).toContain("[contain-intrinsic-size:auto_32px]")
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
        onRenameTo={async () => {}}
        onTrash={() => {}}
        onMoveRequest={() => {}}
        onMove={onMove}
        onSetLabel={() => {}}
        onSetIcon={async () => {}}
        onResetIcon={() => {}}
        trashSupported={true}
        trashDisplayName="Trash"
      />,
    )
    const targetRow = screen.getByText("target").closest<HTMLElement>("[draggable='true']")!

    fireEvent.drop(targetRow, {
      dataTransfer: {
        getData: (type: string) => type === "application/x-mdwn-path"
          ? "/source.md"
          : type === "application/x-mdwn-identity" ? "identity:/source.md" : "",
      },
    })

    await waitFor(() => expect(onMove).toHaveBeenCalledWith(
      "/source.md", "/target", "identity:/source.md", "identity:/target",
    ))
    await Promise.resolve()
  })

  it("does not start dragging a row while its name is being edited", () => {
    render(<FileTree entries={[entry("note.md", "/note.md")]} {...props} />)
    const label = screen.getByText("note")

    fireEvent.doubleClick(label)

    expect(screen.getByRole("textbox").closest("[draggable]")?.getAttribute("draggable")).toBe("false")
  })

  it("captures the source path and identity when dragging starts", () => {
    render(<FileTree entries={[entry("source.md", "/source.md")]} {...props} />)
    const sourceRow = screen.getByText("source").closest<HTMLElement>("[draggable='true']")!
    const setData = vi.fn()

    fireEvent.dragStart(sourceRow, { dataTransfer: { effectAllowed: "", setData } })

    expect(setData).toHaveBeenCalledWith("application/x-mdwn-path", "/source.md")
    expect(setData).toHaveBeenCalledWith("application/x-mdwn-identity", "identity:/source.md")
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
    onRenameTo: async () => {},
    onTrash: () => {},
    onMoveRequest: () => {},
    onMove: async () => {},
    onSetLabel: () => {},
    onSetIcon: async () => {},
    onResetIcon: () => {},
    trashSupported: true,
    trashDisplayName: "Trash",
  }
  const nested = [entry("folder", "/folder", true, [entry("inner.md", "/folder/inner.md"), entry("deep", "/folder/deep", true, [entry("deeper.md", "/folder/deep/deeper.md")])])]

  it("passes the rendered entry identity through context actions", async () => {
    const folder = entry("target", "/target", true, [], "folder-id")
    const onSetIcon = vi.fn(async () => {})
    const onRename = vi.fn()
    const onTrash = vi.fn()
    const onMoveRequest = vi.fn()
    render(
      <FileTree
        entries={[folder]}
        {...props}
        onSetIcon={onSetIcon}
        onRename={onRename} onRenameTo={async () => {}}
        onTrash={onTrash}
        onMoveRequest={onMoveRequest}
      />,
    )
    const row = screen.getByText("target").closest<HTMLElement>("[draggable='true']")!

    fireEvent.contextMenu(row)
    fireEvent.click(await screen.findByText("Set Icon…"))
    expect(screen.getByRole("textbox", { name: /icon for/i })).toBeTruthy()

    fireEvent.contextMenu(row)
    fireEvent.click(await screen.findByText("Move…"))
    expect(onMoveRequest).toHaveBeenCalledWith(expect.objectContaining({ identity: "folder-id" }))

    fireEvent.contextMenu(row)
    fireEvent.click(await screen.findByText("Rename…"))
    expect(onRename).toHaveBeenCalledWith(expect.objectContaining({ identity: "folder-id" }))

    fireEvent.contextMenu(row)
    fireEvent.click(await screen.findByText(/Move to Trash/))
    expect(onTrash).toHaveBeenCalledWith(expect.objectContaining({ identity: "folder-id" }))
  })

  /** They used to open themselves, so a workspace arrived as one long list with
      nothing folded. A folder is a way of not looking at what is inside it. */
  it("starts every folder closed", () => {
    render(<FileTree entries={nested} {...props} />)

    expect(screen.queryByText("inner")).toBeNull()
    expect(screen.getByRole("treeitem", { name: /folder/ }).getAttribute("aria-expanded")).toBe("false")
  })

  it("opens on a press, so a starred folder is not a second copy until asked", () => {
    render(<FileTree entries={nested} {...props} collapsed />)

    expect(screen.queryByText("inner")).toBeNull()
    expect(screen.queryByText("deep")).toBeNull()
    const folder = screen.getByRole("treeitem", { name: /folder/ })
    expect(folder.getAttribute("aria-expanded")).toBe("false")

    fireEvent.click(folder)

    expect(screen.getByText("inner")).toBeTruthy()
    // A folder revealed inside a collapsed tree starts collapsed too.
    expect(screen.getByRole("treeitem", { name: /deep/ }).getAttribute("aria-expanded")).toBe("false")
  })

  it("closes every open folder when asked to collapse them all", () => {
    render(<FileTree entries={nested} {...props} />)
    fireEvent.click(screen.getByRole("treeitem", { name: /folder/ }))
    fireEvent.click(screen.getByRole("treeitem", { name: /deep/ }))
    expect(screen.getByText("deeper")).toBeTruthy()

    act(() => collapseAllFolders())

    expect(screen.queryByText("inner")).toBeNull()
    expect(screen.getByRole("treeitem", { name: /folder/ }).getAttribute("aria-expanded")).toBe("false")
  })

  /** Every row was its own tab stop: measured in the running app as 62 of the
      window's 68 for 61 documents, so a real workspace puts thousands of stops
      between the sidebar and the editor. The tab strip already solves this with a
      roving tabIndex and arrow keys; the tree now does the same. */
  const flat = [entry("first.md", "/first.md"), entry("second.md", "/second.md"), entry("third.md", "/third.md")]

  it("is a single tab stop, on the active row", () => {
    render(<FileTree entries={flat} {...props} activePath="/second.md" />)

    const rows = screen.getAllByRole("treeitem")
    expect(rows.map((row) => row.tabIndex)).toEqual([-1, 0, -1])
  })

  it("falls back to the first row when nothing in this tree is active", () => {
    render(<FileTree entries={flat} {...props} />)

    expect(screen.getAllByRole("treeitem").map((row) => row.tabIndex)).toEqual([0, -1, -1])
  })

  it("moves focus with the arrow keys and jumps with Home and End", () => {
    render(<FileTree entries={flat} {...props} />)
    const rows = screen.getAllByRole("treeitem")
    rows[0].focus()

    fireEvent.keyDown(rows[0], { key: "ArrowDown" })
    expect(document.activeElement).toBe(rows[1])

    fireEvent.keyDown(rows[1], { key: "ArrowDown" })
    expect(document.activeElement).toBe(rows[2])

    fireEvent.keyDown(rows[2], { key: "ArrowDown" })
    expect(document.activeElement).toBe(rows[2])

    fireEvent.keyDown(rows[2], { key: "ArrowUp" })
    expect(document.activeElement).toBe(rows[1])

    fireEvent.keyDown(rows[1], { key: "End" })
    expect(document.activeElement).toBe(rows[2])

    fireEvent.keyDown(rows[2], { key: "Home" })
    expect(document.activeElement).toBe(rows[0])
  })

  it("walks into and out of an expanded folder in visual order", () => {
    render(<FileTree entries={[entry("folder", "/folder", true, [entry("inner.md", "/folder/inner.md")]), entry("after.md", "/after.md")]} {...props} />)
    fireEvent.click(screen.getByRole("treeitem", { name: /folder/ }))
    const rows = screen.getAllByRole("treeitem")
    expect(rows.map((row) => row.textContent)).toEqual(["folder", "inner", "after"])
    rows[0].focus()

    fireEvent.keyDown(rows[0], { key: "ArrowDown" })
    expect(document.activeElement).toBe(rows[1])

    fireEvent.keyDown(rows[1], { key: "ArrowDown" })
    expect(document.activeElement).toBe(rows[2])
  })

  /** The row menu holds the only way to favourite, colour, rename, move or trash
      an entry, and it opens on a contextmenu event. The app binds no key for it,
      so it depends entirely on the platform synthesising one: measured in the
      running app, the Menu key does open it - and Apple keyboards have no Menu
      key, while Shift+F10, the cross-platform convention, produced nothing. On
      macOS those five actions were mouse-only. */
  it("opens the row menu from the keyboard", () => {
    render(<FileTree entries={[entry("note.md", "/note.md")]} {...props} />)
    const row = screen.getByRole("treeitem")
    const opened: string[] = []
    row.closest("[draggable]")!.addEventListener("contextmenu", () => opened.push("contextmenu"))

    fireEvent.keyDown(row, { key: "F10", shiftKey: true })
    expect(opened).toEqual(["contextmenu"])

    fireEvent.keyDown(row, { key: "ContextMenu" })
    expect(opened).toEqual(["contextmenu", "contextmenu"])
  })

  it("leaves other keys to the browser", () => {
    render(<FileTree entries={[entry("note.md", "/note.md")]} {...props} />)
    const row = screen.getByRole("treeitem")
    const opened: string[] = []
    row.closest("[draggable]")!.addEventListener("contextmenu", () => opened.push("contextmenu"))

    fireEvent.keyDown(row, { key: "F10" })
    fireEvent.keyDown(row, { key: "Enter" })
    expect(opened).toEqual([])
  })

  /** Revealing the folders around the open document used to cost one render
      each. A closed folder draws no children, so the folder holding the document
      opened itself in an effect, which mounted the next one, which opened itself
      - and React stops a chain of updates from an effect at fifty. Measured in
      the running app on a workspace of nested folders, following a link to a
      document inside them: at depth 40 the tree revealed all 42 rows, and at
      depth 60 the whole app unmounted with "Maximum update depth exceeded" -
      a blank window, every open document gone with it.

      A folder that is mounted already holding the open document therefore starts
      open, so the whole chain settles in one pass. Closing one by hand still
      works, and the effect still reveals a folder when the reader opens a
      document somewhere else. */
  it("reveals a document nested deeper than React will chain updates", () => {
    const depth = 80
    let child: WorkspaceEntry = entry("deep.md", "/" + Array.from({ length: depth }, (_, i) => `d${i}`).join("/") + "/deep.md")
    for (let level = depth - 1; level >= 0; level -= 1) {
      const path = "/" + Array.from({ length: level + 1 }, (_, i) => `d${i}`).join("/")
      child = entry(`d${level}`, path, true, [child])
    }

    render(
      <FileTree
        entries={[child]}
        activePath={"/" + Array.from({ length: depth }, (_, i) => `d${i}`).join("/") + "/deep.md"}
        favoritePaths={new Set()}
        onOpen={async () => {}}
        onToggleFavorite={() => {}}
        onRename={() => {}}
        onRenameTo={async () => {}}
        onTrash={() => {}}
        onMoveRequest={() => {}}
        onMove={async () => {}}
        onSetLabel={() => {}}
        onSetIcon={async () => {}}
        onResetIcon={() => {}}
        trashSupported={true}
        trashDisplayName="Trash"
      />,
    )

    expect(screen.getByText("deep")).toBeTruthy()
    expect(screen.getAllByRole("treeitem")).toHaveLength(depth + 1)
  })
})

