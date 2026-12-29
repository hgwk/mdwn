// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { show, snapshot, tree } from "@/components/workspace-sidebar.test-support"
import { sidebarWidthRange } from "@/hooks/use-sidebar-width"
import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"

/** Every control now sits beside the thing it acts on. Creating belongs to the
    tree, so it lives on the tree's own heading rather than in the window bar,
    and the workspace it creates into is named in the footer right next to the
    count - "which folder, how many documents" reads as one line. */
describe("the workspace sidebar", () => {
  afterEach(cleanup)

  // The tab strip and the tree both answer Home and End, so a reader who has
  // learnt that in one place expects it in the other. The separator is the only
  // control that used to stop at the arrow keys, which left the two extremes of
  // the sidebar reachable by holding an arrow down and no other way.
  it("moves the sidebar to each end of its range from Home and End", () => {
    const widths: number[] = []
    show({ width: 256, onResizeBy: (delta) => widths.push(256 + delta) })
    const separator = screen.getByRole("separator", { name: "Resize sidebar" })

    fireEvent.keyDown(separator, { key: "Home" })
    fireEvent.keyDown(separator, { key: "End" })

    expect(widths).toEqual([sidebarWidthRange.minimum, sidebarWidthRange.maximum])
  })

  // The value a screen reader announces has to be the range the width is really
  // clamped to, so both come from one place.
  it("announces the range the width is actually clamped to", () => {
    show({ width: 256 })
    const separator = screen.getByRole("separator", { name: "Resize sidebar" })

    expect(separator.getAttribute("aria-valuemin")).toBe(String(sidebarWidthRange.minimum))
    expect(separator.getAttribute("aria-valuemax")).toBe(String(sidebarWidthRange.maximum))
  })

  it("calls the tree's own heading is the app's word for these, not \"Files\"", () => {
    show()

    expect(screen.getByRole("heading", { name: "Documents" })).toBeTruthy()
    expect(screen.queryByRole("heading", { name: "Files" })).toBeNull()
  })

  it("creates a document and a folder from the tree heading", () => {
    const onNewDocument = vi.fn()
    const onNewFolder = vi.fn()
    show({ onNewDocument, onNewFolder })

    fireEvent.click(screen.getByRole("button", { name: "New document" }))
    fireEvent.click(screen.getByRole("button", { name: "New folder" }))

    expect(onNewDocument).toHaveBeenCalledTimes(1)
    expect(onNewFolder).toHaveBeenCalledTimes(1)
  })

  it("passes source and workspace identities when dropping on the root", () => {
    const onMove = vi.fn(async () => {})
    show({ onMove })

    fireEvent.drop(screen.getByRole("tree", { name: "Workspace documents" }), {
      dataTransfer: {
        getData: (type: string) => type === "application/x-mdwn-path"
          ? "/w/readme.md"
          : type === "application/x-mdwn-identity" ? "readme-id" : "",
      },
    })

    expect(onMove).toHaveBeenCalledWith(
      "/w/readme.md", "/w", "readme-id", "workspace-id",
    )
  })

  // A file carries one Finder colour, so the eight choices are a single-choice
  // set. They were plain menu items: the colour was applied to the row's text and
  // the menu that assigns it said nothing about which one was on, so the only way
  // to read the current colour was to look at the row and know the palette.
  /** Favorites explains itself when empty and the Documents section did not, so a
      folder MDWN can list nothing from looked the same as a broken app: a blank
      area under a heading, with only "· 0 documents" in small text at the bottom
      to go on. Symbolic links are the case that stings - they are deliberately
      neither displayed nor followed, so a reader whose note is a link into
      Dropbox sees no row and is told nothing anywhere. */
  it("says why the Documents section is empty", () => {
    show({ snapshot: { ...snapshot, tree: [] } as unknown as WorkspaceSnapshot })

    expect(screen.getByText(/no \.md or \.markdown documents here/i)).toBeTruthy()
  })

  // The empty tree is still where a drop lands, so the message goes beside it
  // rather than instead of it.
  it("keeps the tree as a drop target while it is empty", () => {
    const onMove = vi.fn(async () => {})
    show({ snapshot: { ...snapshot, tree: [] } as unknown as WorkspaceSnapshot, onMove })

    fireEvent.drop(screen.getByRole("tree", { name: "Workspace documents" }), {
      dataTransfer: {
        getData: (type: string) => type === "application/x-mdwn-path"
          ? "/elsewhere/readme.md"
          : type === "application/x-mdwn-identity" ? "readme-id" : "",
      },
    })

    expect(onMove).toHaveBeenCalledWith("/elsewhere/readme.md", "/w", "readme-id", "workspace-id")
  })

  it("says which colour is already assigned", async () => {
    const coloured = [
      { name: "readme.md", path: "/w/readme.md", isDir: false, label: 4, identity: "readme-id" } as WorkspaceEntry,
    ]
    show({ snapshot: { ...snapshot, tree: coloured } as WorkspaceSnapshot })
    const row = screen.getByText("readme").closest<HTMLElement>("[draggable='true']")!

    fireEvent.contextMenu(row)
    fireEvent.click(await screen.findByText("Assign Color"))

    const checked = await screen.findByRole("menuitemradio", { checked: true })
    expect(checked.textContent).toContain("Blue")
    const options = screen.getAllByRole("menuitemradio").map((item) => item.textContent)
    expect(options).toEqual(["None", "Gray", "Green", "Purple", "Blue", "Yellow", "Red", "Orange"])
  })

  it("opens the keyboard-accessible Move dialog route from the context menu", async () => {
    const onMoveRequest = vi.fn()
    show({ onMoveRequest })
    const row = screen.getByText("notes").closest<HTMLElement>("[draggable='true']")!

    fireEvent.contextMenu(row)
    fireEvent.click(await screen.findByText("Move…"))

    expect(onMoveRequest).toHaveBeenCalledWith(expect.objectContaining({
      path: "/w/notes", identity: "notes-id",
    }))
  })

  /** There are two complementary regions in the window now that settings has a
      panel of its own, and a landmark list that reads "complementary" beside
      "Settings, complementary" leaves the reader to guess which is which. */
  it("names itself as a region of the window", () => {
    show()

    expect(screen.getByRole("complementary", { name: "Workspace" })).toBeTruthy()
  })

  /** Cmd+\\ with the focus on a row takes the row out of the page. Measured in the
      running app: the focus was on the body, hidden and shown again alike. */
  it("hands the focus to the document when it is hidden from under the reader", () => {
    const panel = document.createElement("section")
    panel.id = "document-editor-panel"
    panel.innerHTML = '<div contenteditable="true" tabindex="0"></div>'
    document.body.append(panel)
    try {
      const { unmount } = show()
      screen.getByRole("treeitem", { name: "readme" }).focus()
      unmount()
      expect(document.activeElement).toBe(panel.firstElementChild)

      const outside = document.createElement("button")
      panel.append(outside)
      const again = show()
      outside.focus()
      again.unmount()
      expect(document.activeElement).toBe(outside)
    } finally {
      panel.remove()
    }
  })
})
