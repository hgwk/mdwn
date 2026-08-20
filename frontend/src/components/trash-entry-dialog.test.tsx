// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { TrashEntryDialog } from "@/components/trash-entry-dialog"
import type { WorkspaceEntry } from "@/types"

const file = (name: string): WorkspaceEntry => ({ name, path: `/w/${name}`, isDir: false }) as WorkspaceEntry

const folder = (children: WorkspaceEntry[]): WorkspaceEntry =>
  ({ name: "notes", path: "/w/notes", isDir: true, children }) as WorkspaceEntry

function show(entry: WorkspaceEntry) {
  render(
    <TrashEntryDialog
      entry={entry}
      onOpenChange={() => {}}
      onTrash={async () => {}}
      displayName="Trash"
      recoverable
    />,
  )
}

describe("TrashEntryDialog", () => {
  afterEach(cleanup)

  it("says how much a folder is taking with it", () => {
    show(folder([file("a.md"), file("b.md"), folder([file("c.md")])]))

    expect(screen.getByText(/3 documents inside it/i)).toBeTruthy()
  })

  it("counts a single document in the singular", () => {
    show(folder([file("only.md")]))

    expect(screen.getByText(/the document inside it/i)).toBeTruthy()
  })

  it("does not claim contents for an empty folder", () => {
    show(folder([]))

    expect(screen.getByText(/^The folder can be recovered/i)).toBeTruthy()
  })
})

/** Same shape as the name dialogs: confirming a trash that cannot happen left
    this prompt open with its reason only in the workspace banner, behind the
    dimmed overlay. Pressing the destructive button again did the same nothing. */
describe("a trash that is refused", () => {
  afterEach(cleanup)

  it("says in the prompt why nothing was moved", async () => {
    render(
      <TrashEntryDialog
        entry={file("stuck.md")}
        onOpenChange={() => {}}
        onTrash={() => Promise.reject(new Error("“stuck.md” couldn’t be moved to the trash"))}
        displayName="Trash"
        recoverable
      />,
    )

    fireEvent.click(screen.getByRole("button", { name: /Move to Trash/i }))

    await waitFor(() => expect(screen.getByText(/couldn’t be moved to the trash/i)).toBeTruthy())
  })

  it("still closes when the trash succeeds", async () => {
    const onOpenChange = vi.fn()
    render(
      <TrashEntryDialog
        entry={file("gone.md")}
        onOpenChange={onOpenChange}
        onTrash={() => Promise.resolve()}
        displayName="Trash"
        recoverable
      />,
    )

    fireEvent.click(screen.getByRole("button", { name: /Move to Trash/i }))

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })
})
