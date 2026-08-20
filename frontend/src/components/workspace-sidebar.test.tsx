// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { WorkspaceSidebar } from "@/components/workspace-sidebar"
import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"

const tree: WorkspaceEntry[] = [
  { name: "readme.md", path: "/w/readme.md", isDir: false, label: 0 } as WorkspaceEntry,
  {
    name: "notes",
    path: "/w/notes",
    isDir: true,
    label: 0,
    children: [{ name: "daily.md", path: "/w/notes/daily.md", isDir: false, label: 0 } as WorkspaceEntry],
  } as WorkspaceEntry,
]

const snapshot = { name: "ws", path: "/w", tree } as WorkspaceSnapshot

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
    onTrash: () => {},
    onMove: async () => {},
    onSetLabel: () => {},
    onChooseIcon: () => {},
    onResetIcon: () => {},
    onNewDocument: () => {},
    onNewFolder: () => {},
    onOpenWorkspace: () => {},
    trashSupported: true,
    trashDisplayName: "Trash",
    onResizeStart: () => {},
    onResizeBy: () => {},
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
    show({ onOpenWorkspace })

    const footer = screen.getByRole("contentinfo")
    expect(footer.textContent).toContain("ws")
    expect(footer.textContent).toContain("2 documents")

    fireEvent.click(screen.getByRole("button", { name: "Open a different folder" }))
    expect(onOpenWorkspace).toHaveBeenCalledTimes(1)
  })
})
