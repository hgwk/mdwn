// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { RenameEntryDialog } from "@/components/rename-entry-dialog"
import type { WorkspaceEntry } from "@/types"

const entry = { name: "note.md", path: "/w/note.md", isDir: false, identity: "note-id" } as WorkspaceEntry

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => { resolve = done })
  return { promise, resolve }
}

function show(onRename: (path: string, name: string, expectedIdentity: string) => Promise<void>) {
  return render(<RenameEntryDialog entry={entry} onOpenChange={() => {}} onRename={onRename} />)
}

function submit(name: string) {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: name } })
  fireEvent.click(screen.getByRole("button", { name: "Rename" }))
}

/** A refused rename used to report itself only through the workspace banner,
    which sits behind this modal's dimmed, blurred overlay. The dialog stayed
    open - so the typing survived - but said nothing, and pressing Rename again
    did the same nothing. The reason has to be where the reader is looking. */
describe("RenameEntryDialog", () => {
  afterEach(cleanup)

  // Same contract as the create dialogs and the inline field in the tree: the
  // refused field reports itself invalid and points at the reason.
  it("marks the refused field invalid and points it at the reason", async () => {
    show(() => Promise.reject(new Error("an item with that name already exists")))

    submit("taken.md")
    const reason = await waitFor(() => screen.getByText(/already exists/i))
    const field = screen.getByRole("textbox")

    expect(field.getAttribute("aria-invalid")).toBe("true")
    expect(field.getAttribute("aria-describedby")).toBe(reason.id)
    expect(reason.id).toBeTruthy()
  })

  it("says in the dialog why the rename was refused", async () => {
    show(() => Promise.reject(new Error("an item with that name already exists")))

    submit("taken.md")

    await waitFor(() => expect(screen.getByText(/an item with that name already exists/i)).toBeTruthy())
  })

  it("drops the refusal once the name is changed again", async () => {
    show(() => Promise.reject(new Error("an item with that name already exists")))

    submit("taken.md")
    await waitFor(() => expect(screen.getByText(/already exists/i)).toBeTruthy())
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "fresh.md" } })

    expect(screen.queryByText(/already exists/i)).toBeNull()
  })

  it("closes on a rename that succeeds", async () => {
    const onOpenChange = vi.fn()
    const onRename = vi.fn(() => Promise.resolve())
    render(<RenameEntryDialog entry={entry} onOpenChange={onOpenChange} onRename={onRename} />)

    submit("fresh.md")

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(onRename).toHaveBeenCalledWith("/w/note.md", "fresh.md", "note-id")
  })

  it("submits a rename at most once while it is pending", async () => {
    let finish!: () => void
    const pending = new Promise<void>((resolve) => { finish = resolve })
    const onRename = vi.fn(() => pending)
    show(onRename)
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "fresh.md" } })
    const form = screen.getByRole("textbox").closest("form")!
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(onRename).toHaveBeenCalledOnce()
    finish()
    await waitFor(() => expect(screen.queryByText(/Renaming…/)).toBeNull())
  })

  it("blocks dismiss gestures while a rename is pending", async () => {
    const pending = deferred()
    const onOpenChange = vi.fn()
    render(<RenameEntryDialog entry={entry} onOpenChange={onOpenChange} onRename={() => pending.promise} />)
    submit("fresh.md")

    expect(screen.queryByRole("button", { name: "Close" })).toBeNull()
    fireEvent.keyDown(document, { key: "Escape" })
    const overlay = document.querySelector<HTMLElement>("[data-slot='dialog-overlay']")!
    fireEvent.pointerDown(overlay)
    fireEvent.pointerUp(overlay)
    fireEvent.click(overlay)
    await act(async () => { await Promise.resolve() })
    expect(onOpenChange).not.toHaveBeenCalled()

    pending.resolve()
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("ignores a stale rename completion after the target changes", async () => {
    const first = deferred()
    const second = deferred()
    const next = { ...entry, name: "other.md", path: "/w/other.md", identity: "other-id" } as WorkspaceEntry
    const onOpenChange = vi.fn()
    const onRename = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const view = render(<RenameEntryDialog entry={entry} onOpenChange={onOpenChange} onRename={onRename} />)
    submit("old-result.md")
    view.rerender(<RenameEntryDialog entry={next} onOpenChange={onOpenChange} onRename={onRename} />)
    submit("current-result.md")

    expect(onRename).toHaveBeenNthCalledWith(1, "/w/note.md", "old-result.md", "note-id")
    expect(onRename).toHaveBeenNthCalledWith(2, "/w/other.md", "current-result.md", "other-id")

    await act(async () => { first.resolve(); await first.promise })
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByRole("textbox", { name: "Document name" })).toHaveProperty("value", "current-result.md")

    await act(async () => { second.resolve(); await second.promise })
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledOnce())
  })

  it("gives the filename field an accessible form name", () => {
    show(async () => {})
    expect(screen.getByRole("textbox", { name: "Document name" }).getAttribute("name")).toBe("entry-name")
  })

  it("passes an empty identity through for fail-closed handling", async () => {
    const onRename = vi.fn(async () => {})
    render(
      <RenameEntryDialog
        entry={{ ...entry, identity: undefined } as WorkspaceEntry}
        onOpenChange={() => {}}
        onRename={onRename}
      />,
    )
    submit("fresh.md")
    await waitFor(() => expect(onRename).toHaveBeenCalledWith("/w/note.md", "fresh.md", ""))
  })
})
