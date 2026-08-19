// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { RenameEntryDialog } from "@/components/rename-entry-dialog"
import type { WorkspaceEntry } from "@/types"

const entry = { name: "note.md", path: "/w/note.md", isDir: false } as WorkspaceEntry

function show(onRename: (path: string, name: string) => Promise<void>) {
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
    expect(onRename).toHaveBeenCalledWith("/w/note.md", "fresh.md")
  })
})
