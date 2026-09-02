// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { WorkspaceSidebar } from "@/components/workspace-sidebar"
import { sidebarWidthRange } from "@/hooks/use-sidebar-width"
import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"

const tree: WorkspaceEntry[] = [
  { name: "readme.md", path: "/w/readme.md", isDir: false, label: 0, identity: "readme-id" } as WorkspaceEntry,
  {
    name: "notes",
    path: "/w/notes",
    isDir: true,
    label: 0,
    identity: "notes-id",
    children: [{ name: "daily.md", path: "/w/notes/daily.md", isDir: false, label: 0, identity: "daily-id" } as WorkspaceEntry],
  } as WorkspaceEntry,
]

const snapshot = { name: "ws", path: "/w", tree, identity: "workspace-id" } as WorkspaceSnapshot

/** The sidebar's footer sits inside the sidebar's own <aside>, and a <footer>
    with a sectioning ancestor has no contentinfo role in a browser - only
    testing-library resolves it as one, so getByRole("contentinfo") passed here
    for a reason the app does not share. Read in the running app: the element is
    there and the role is not. These tests read the element. */
function summary(container: HTMLElement) {
  return container.querySelector("footer")?.textContent ?? ""
}

function show(handlers: Partial<Parameters<typeof WorkspaceSidebar>[0]> = {}) {
  const props = {
    snapshot,
    activePath: null,
    themeMode: "system" as const,
    favoritePaths: new Set<string>(),
    width: 256,
    onOpenDocument: async () => {},
    onCycleTheme: () => {},
    onToggleFavorite: () => {},
    onRename: () => {},
    onRenameTo: async () => {},
    onTrash: () => {},
    onMoveRequest: () => {},
    onMove: async () => {},
    onSetLabel: () => {},
    onSetIcon: async () => {},
    onResetIcon: () => {},
    onNewDocument: () => {},
    onNewFolder: () => {},
    onOpenWorkspace: () => {},
    trashSupported: true,
    trashDisplayName: "Trash",
    onResizeStart: () => {},
    onResizeBy: () => {},
    widthMaximum: 420,
    ...handlers,
  }
  return render(<WorkspaceSidebar {...props} />)
}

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

  it("names the workspace beside the count and opens another from there", () => {
    const onOpenWorkspace = vi.fn()
    const view = show({ onOpenWorkspace })

    expect(summary(view.container)).toContain("ws")
    expect(summary(view.container)).toContain("2 documents")

    fireEvent.click(screen.getByRole("button", { name: "Open a different folder" }))
    expect(onOpenWorkspace).toHaveBeenCalledTimes(1)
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

  /** The scan passes symbolic links over on purpose and now says how many, so the
      footer that already counts documents accounts for them in the same breath.
      A sentence that mentioned links unconditionally told that to everyone,
      including the readers who have none. */
  it.each([
    [2, "2 symbolic links skipped"],
    [1, "1 symbolic link skipped"],
  ])("accounts for %i links the scan passed over", (skippedLinks, expected) => {
    const view = show({ snapshot: { ...snapshot, skippedLinks } as unknown as WorkspaceSnapshot })

    expect(summary(view.container)).toContain(expected)
  })

  it("says nothing about links when the scan passed none over", () => {
    const view = show()

    expect(summary(view.container)).not.toMatch(/skipped/i)
  })

  /** A folder the account cannot read is deliberately not allowed to fail the
      whole scan, and the row it leaves behind expands to nothing - measured in
      the running app at mode 000 with a document inside it, indistinguishable
      from an empty folder. Counted apart from the links: one is on purpose and
      the other is not, and calling an unreadable folder a skipped link would say
      the wrong one. */
  it.each([
    [2, "2 folders could not be read"],
    [1, "1 folder could not be read"],
  ])("accounts for %i folders the scan could not read", (unreadableFolders, expected) => {
    const view = show({ snapshot: { ...snapshot, unreadableFolders } as unknown as WorkspaceSnapshot })

    expect(summary(view.container)).toContain(expected)
  })

  /** A named pipe called pipe.md is a Markdown document by its name and nothing
      like one underneath, so the scan passes it over - it has to, because opening
      one waits for a writer and a workspace holding one never finished opening.
      A reader who can see it in Finder is owed the same account as for a link,
      and it is not a link, so it is counted and said separately. */
  it.each([
    [2, "2 entries are not files or folders"],
    [1, "1 entry is not a file or folder"],
  ])("accounts for %i entries that are neither", (skippedEntries, expected) => {
    const view = show({ snapshot: { ...snapshot, skippedEntries } as unknown as WorkspaceSnapshot })

    expect(summary(view.container)).toContain(expected)
  })

  it("says nothing about them when every entry was a file or a folder", () => {
    const view = show()

    expect(summary(view.container)).not.toMatch(/not (a )?files? or/i)
  })

  it("keeps the three accounts apart when all of them happened", () => {
    const view = show({ snapshot: {
      ...snapshot, skippedLinks: 1, unreadableFolders: 1, skippedEntries: 1,
    } as unknown as WorkspaceSnapshot })

    const text = summary(view.container)
    expect(text).toContain("1 symbolic link skipped")
    expect(text).toContain("1 folder could not be read")
    expect(text).toContain("1 entry is not a file or folder")
  })

  it("says nothing about unreadable folders when it could read them all", () => {
    const view = show()

    expect(summary(view.container)).not.toMatch(/could not be read/i)
  })

  it("reports links and unreadable folders separately when both happened", () => {
    const view = show({ snapshot: { ...snapshot, skippedLinks: 1, unreadableFolders: 1 } as unknown as WorkspaceSnapshot })

    expect(summary(view.container)).toContain("1 symbolic link skipped")
    expect(summary(view.container)).toContain("1 folder could not be read")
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

  /** Measured in the running app with the sidebar dragged to its narrowest, 196px:
      the counts refused to shrink or wrap, so they ran to 212px - sixteen past the
      sidebar's edge and straight across the theme toggle sitting at 159 to 187 -
      and were cut off with no ellipsis to say so, while the folder name beside
      them was squeezed to nothing. Neither may leave the footer. */
  it("keeps the counts inside the footer when the sidebar is at its narrowest", () => {
    show()

    const counts = screen.getByText(/documents/, { selector: "span" })
    expect(counts.className).toContain("truncate")
    expect(counts.className).toContain("min-w-0")
    expect(counts.className).not.toContain("shrink-0")
    expect(counts.className).not.toContain("whitespace-nowrap")
    // Faster than the folder name beside it, so the name is what survives.
    expect(counts.className).toContain("shrink-[4]")
  })
})
