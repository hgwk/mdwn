// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { TrashEntryDialog } from "@/components/trash-entry-dialog"
import { WorkspaceSidebar } from "@/components/workspace-sidebar"
import type { TrashTarget, WorkspaceEntry, WorkspaceSnapshot } from "@/types"

/** Two surfaces state how many documents a folder holds: the sidebar footer
    counts the workspace, and the trash prompt counts the folder it is about to
    take - "the least reversible thing MDWN does", by its own comment, and the
    only number telling the reader the size of it.

    They were two hand-copied implementations of the same rule in two files,
    identical and joined by nothing, so nothing would have caught them drifting
    apart. Two different numbers for the same folder is bad enough on the footer;
    on the destructive prompt an undercount understates what is about to move.
    One tree, and both surfaces are asked about it here. */
describe("how many documents a folder holds", () => {
  afterEach(cleanup)

  const file = (name: string, path: string): WorkspaceEntry =>
    ({ name, path, isDir: false, label: 0, identity: `${name}-id` }) as WorkspaceEntry
  const dir = (name: string, path: string, children: WorkspaceEntry[]): WorkspaceEntry =>
    ({ name, path, isDir: true, label: 0, identity: `${name}-id`, children }) as WorkspaceEntry

  // Nested folders and an empty one: the cases where a careless count differs
  // from a careful one.
  const notes = dir("notes", "/w/notes", [
    file("daily.md", "/w/notes/daily.md"),
    dir("archive", "/w/notes/archive", [
      file("last-year.md", "/w/notes/archive/last-year.md"),
      file("older.md", "/w/notes/archive/older.md"),
    ]),
    dir("empty", "/w/notes/empty", []),
  ])

  const spoken = (text: string) => {
    const found = /(\d+) documents?/.exec(text)
    if (!found) throw new Error(`no count in ${JSON.stringify(text)}`)
    return Number(found[1])
  }

  it("is the same number in the footer and on the trash prompt", () => {
    const snapshot = { name: "w", path: "/w", tree: [notes], identity: "workspace-id" } as WorkspaceSnapshot
    const sidebar = render(
      <WorkspaceSidebar
        snapshot={snapshot} activePath={null} themeMode="system" favoritePaths={new Set<string>()} width={256} widthMaximum={420}
        onOpenDocument={async () => {}} onCycleTheme={() => {}} onToggleFavorite={() => {}} onRename={() => {}}
        onRenameTo={async () => {}} onTrash={() => {}} onMoveRequest={() => {}} onMove={async () => {}}
        onSetLabel={() => {}} onSetIcon={async () => {}} onResetIcon={() => {}} onNewDocument={() => {}}
        onNewFolder={() => {}} onOpenWorkspace={() => {}} trashSupported trashDisplayName="Trash"
        onResizeStart={() => {}} onResizeBy={() => {}} onResizeReset={() => {}}
      />,
    )
    const inTheFooter = spoken(sidebar.container.querySelector("footer")?.textContent ?? "")
    cleanup()

    render(
      <TrashEntryDialog
        target={{ entry: notes, identity: "01020304" } as TrashTarget}
        onOpenChange={() => {}} onTrash={async () => {}} displayName="Trash" recoverable
      />,
    )
    const onThePrompt = spoken(screen.getByText(/everything in it/i).textContent ?? "")

    expect(onThePrompt).toBe(inTheFooter)
    // Named outright as well: an agreement test alone passes if both go wrong
    // together, and three is what this tree holds.
    expect(inTheFooter).toBe(3)
  })
})
