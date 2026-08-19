// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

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
