// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const reveal = vi.fn((_path: string) => Promise.resolve())
vi.mock("../../wailsjs/go/main/App", () => ({ RevealEntry: (path: string) => reveal(path) }))
const copied = vi.fn((_text: string) => Promise.resolve(true))
vi.mock("../../wailsjs/runtime/runtime", () => ({ ClipboardSetText: (text: string) => copied(text) }))
const { EntryContextMenu } = await import("@/components/tree-row-menu")
import type { RowActions } from "@/components/tree-row-actions"
import type { WorkspaceEntry } from "@/types"

describe("a row's menu", () => {
  afterEach(cleanup)

  it("shows the entry in the system's file manager", async () => {
    const entry = { name: "note.md", path: "/w/note.md", relative: "note.md", isDir: false, label: 0 } as WorkspaceEntry
    render(<EntryContextMenu entry={entry} favorite={false} {...({ trashSupported: false } as unknown as RowActions)}><span>note</span></EntryContextMenu>)

    fireEvent.contextMenu(screen.getByText("note"))
    fireEvent.click(await screen.findByText(/Reveal in Finder|Show in/))

    expect(reveal).toHaveBeenCalledWith("/w/note.md")
  })

  it("copies the entry's path, whole or from the workspace", async () => {
    const entry = { name: "day.md", path: "/w/notes/day.md", relative: "notes/day.md", isDir: false, label: 0 } as WorkspaceEntry
    render(<EntryContextMenu entry={entry} favorite={false} {...({ trashSupported: false } as unknown as RowActions)}><span>day</span></EntryContextMenu>)

    fireEvent.contextMenu(screen.getByText("day"))
    fireEvent.click(await screen.findByText("Copy Path"))
    fireEvent.contextMenu(screen.getByText("day"))
    fireEvent.click(await screen.findByText("Copy Relative Path"))

    expect(copied.mock.calls.map(([text]) => text)).toEqual(["/w/notes/day.md", "notes/day.md"])
  })
})
