import { describe, expect, it } from "vitest"

import { aModalIsOpen, type ModalSources } from "@/lib/modal-state"
import type { TrashTarget, WorkspaceEntry } from "@/types"

const entry = { name: "note.md", path: "/w/note.md", relative: "note.md", isDir: false, label: 0 } as WorkspaceEntry

const nothingOpen: ModalSources = {
  creatingDocument: false,
  creatingFolder: false,
  renaming: null,
  moving: null,
  trashing: null,
  unsavedPrompt: null,
  choosingComparison: false,
  quickOpen: false,
  goingToHeading: false,
  searching: false,
  openRecent: false,
  sendingReference: false,
  pastVersions: false,
}

/** Window shortcuts used to fire past an open dialog - with New document up,
    Cmd+W closed the document behind it while the dialog stayed. Every dialog the
    app can put in front of the reader has to count, including the two that keep
    their state outside the dialog hook: the trash confirmation and the unsaved
    changes prompt. */
describe("whether a modal is in front of the reader", () => {
  it("is not, when none of them is", () => {
    expect(aModalIsOpen(nothingOpen)).toBe(false)
  })

  const somethingOpen: { [K in keyof ModalSources]: ModalSources } = {
    creatingDocument: { ...nothingOpen, creatingDocument: true },
    creatingFolder: { ...nothingOpen, creatingFolder: true },
    renaming: { ...nothingOpen, renaming: entry },
    moving: { ...nothingOpen, moving: entry },
    trashing: { ...nothingOpen, trashing: { entry, identity: "note-id" } as unknown as TrashTarget },
    unsavedPrompt: { ...nothingOpen, unsavedPrompt: { title: "t", description: "d", documentNames: [] } },
    choosingComparison: { ...nothingOpen, choosingComparison: true },
    quickOpen: { ...nothingOpen, quickOpen: true },
    goingToHeading: { ...nothingOpen, goingToHeading: true },
    searching: { ...nothingOpen, searching: true },
    openRecent: { ...nothingOpen, openRecent: true },
    sendingReference: { ...nothingOpen, sendingReference: true },
    pastVersions: { ...nothingOpen, pastVersions: true },
  }

  // Every source listed has to count on its own - a dialog added to the interface
  // and forgotten in one of these reads as nothing being in front of the reader.
  it.each(Object.keys(somethingOpen) as (keyof ModalSources)[])("is, for %s alone", (source) => {
    expect(aModalIsOpen(somethingOpen[source])).toBe(true)
  })
})
