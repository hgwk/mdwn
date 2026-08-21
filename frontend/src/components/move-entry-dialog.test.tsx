// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { MoveEntryDialog } from "@/components/move-entry-dialog"
import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"

const source = {
  name: "note.md", path: "/w/a/note.md", relative: "a/note.md",
  isDir: false, label: 0, identity: "source-id",
} as unknown as WorkspaceEntry
const child = {
  name: "child", path: "/w/a/child", relative: "a/child",
  isDir: true, label: 0, identity: "child-id", children: [],
} as unknown as WorkspaceEntry
const folderA = {
  name: "a", path: "/w/a", relative: "a", isDir: true, label: 0,
  identity: "a-id", children: [source, child],
} as unknown as WorkspaceEntry
const folderB = {
  name: "a", path: "/w/b", relative: "b", isDir: true, label: 0,
  identity: "b-id", children: [],
} as unknown as WorkspaceEntry
const snapshot = {
  name: "work", path: "/w", identity: "root-id", tree: [folderA, folderB],
} as unknown as WorkspaceSnapshot

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => { resolve = done })
  return { promise, resolve }
}

function show(onMove: Parameters<typeof MoveEntryDialog>[0]["onMove"], entry = source) {
  return render(
    <MoveEntryDialog
      entry={entry}
      snapshot={snapshot}
      onOpenChange={() => {}}
      onMove={onMove}
    />,
  )
}

function selectTarget(path = "/w/b") {
  fireEvent.change(screen.getByRole("combobox", { name: "Destination Folder" }), {
    target: { value: path },
  })
}

describe("MoveEntryDialog", () => {
  afterEach(cleanup)

  it("offers valid folders with full relative labels", () => {
    show(async () => {})
    const options = screen.getAllByRole("option").map((option) => option.textContent)
    expect(options).toEqual(["work — workspace root", "a/child", "b"])
    expect(options).not.toContain("a")
  })

  it("submits captured source and target identities", async () => {
    const onMove = vi.fn(async () => {})
    const onOpenChange = vi.fn()
    render(
      <MoveEntryDialog
        entry={source}
        snapshot={snapshot}
        onOpenChange={onOpenChange}
        onMove={onMove}
      />,
    )
    selectTarget()

    fireEvent.click(screen.getByRole("button", { name: "Move" }))

    await waitFor(() => expect(onMove).toHaveBeenCalledWith(
      source.path, folderB.path, "source-id", "b-id",
    ))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("guards double submit and dismiss gestures while pending", async () => {
    const pending = deferred()
    const onMove = vi.fn(() => pending.promise)
    const onOpenChange = vi.fn()
    render(
      <MoveEntryDialog
        entry={source}
        snapshot={snapshot}
        onOpenChange={onOpenChange}
        onMove={onMove}
      />,
    )
    selectTarget()
    const form = screen.getByRole("combobox").closest("form")!
    fireEvent.submit(form)
    fireEvent.submit(form)

    expect(onMove).toHaveBeenCalledOnce()
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull()
    fireEvent.keyDown(document, { key: "Escape" })
    const overlay = document.querySelector<HTMLElement>("[data-slot='dialog-overlay']")!
    fireEvent.pointerDown(overlay)
    fireEvent.pointerUp(overlay)
    fireEvent.click(overlay)
    expect(onOpenChange).not.toHaveBeenCalled()

    pending.resolve()
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("does not reset a pending submit when only snapshot identities refresh", async () => {
    const pending = deferred()
    const onMove = vi.fn(() => pending.promise)
    const onOpenChange = vi.fn()
    const view = render(
      <MoveEntryDialog entry={source} snapshot={snapshot} onOpenChange={onOpenChange} onMove={onMove} />,
    )
    selectTarget()
    fireEvent.click(screen.getByRole("button", { name: "Move" }))
    const refreshed = {
      ...snapshot, tree: [folderA, { ...folderB, identity: "b-current" }],
    } as unknown as WorkspaceSnapshot

    view.rerender(
      <MoveEntryDialog entry={source} snapshot={refreshed} onOpenChange={onOpenChange} onMove={onMove} />,
    )
    fireEvent.submit(screen.getByRole("combobox").closest("form")!)
    fireEvent.keyDown(document, { key: "Escape" })

    expect(onMove).toHaveBeenCalledOnce()
    expect(onOpenChange).not.toHaveBeenCalled()
    await act(async () => { pending.resolve(); await pending.promise })
  })

  it("keeps a valid selected target when its identity refreshes before submit", async () => {
    const onMove = vi.fn(async () => {})
    const view = show(onMove)
    selectTarget()
    const refreshed = {
      ...snapshot, tree: [folderA, { ...folderB, identity: "b-current" }],
    } as unknown as WorkspaceSnapshot

    view.rerender(
      <MoveEntryDialog entry={source} snapshot={refreshed} onOpenChange={() => {}} onMove={onMove} />,
    )
    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe(folderB.path)
    fireEvent.click(screen.getByRole("button", { name: "Move" }))

    await waitFor(() => expect(onMove).toHaveBeenCalledWith(
      source.path, folderB.path, source.identity, "b-current",
    ))
  })

  it("keeps each submit tied to the entry identity from that render", async () => {
    const first = deferred()
    const second = deferred()
    const replacement = { ...source, identity: "replacement-id" } as WorkspaceEntry
    const onMove = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const view = show(onMove)
    selectTarget()
    fireEvent.click(screen.getByRole("button", { name: "Move" }))
    view.rerender(
      <MoveEntryDialog
        entry={replacement}
        snapshot={snapshot}
        onOpenChange={() => {}}
        onMove={onMove}
      />,
    )
    selectTarget()
    fireEvent.click(screen.getByRole("button", { name: "Move" }))

    expect(onMove).toHaveBeenNthCalledWith(1, source.path, folderB.path, "source-id", "b-id")
    expect(onMove).toHaveBeenNthCalledWith(2, source.path, folderB.path, "replacement-id", "b-id")
    await act(async () => { first.resolve(); second.resolve(); await Promise.all([first.promise, second.promise]) })
  })
})
