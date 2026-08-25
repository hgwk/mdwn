// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { DocumentFooter } from "@/components/document-footer"

function show(mode: "source" | "formatted", onToggleMode = async () => {}) {
  return render(
    <DocumentFooter
      workspacePath="/w"
      documentPath="/w/note.md"
      mode={mode}
      saveState="Saved"
      onToggleMode={onToggleMode}
      comparable={false}
      onCompare={() => {}}
    />,
  )
}

/** A control with two states, so the state is what it reports rather than
    something spelled out in a name that changes under the reader. The label used
    to be a sentence - "Markdown source view. Show formatted preview" - which a
    screen reader had to hear out to the end twice to learn one bit. */
describe("the footer's view switch", () => {
  afterEach(cleanup)

  it("is one named control whose pressed state is the view", () => {
    show("source")

    expect(screen.getByRole("button", { name: "Formatted preview", pressed: false })).toBeTruthy()
  })

  it("reads as pressed while the preview is what is showing", () => {
    show("formatted")

    expect(screen.getByRole("button", { name: "Formatted preview", pressed: true })).toBeTruthy()
  })

  /** Its state is the mode it is given, not something it keeps for itself: a
      switch that lit up on press would lie whenever the switch was refused -
      which is what happens to a document too large to lay out. */
  it("says what the mode is rather than what was asked for", async () => {
    const view = show("source", async () => {})

    view.rerender(
      <DocumentFooter
        workspacePath="/w" documentPath="/w/note.md" mode="source" saveState="Saved"
        onToggleMode={async () => {}} comparable={false} onCompare={() => {}}
      />,
    )

    expect(screen.getByRole("button", { name: "Formatted preview", pressed: false })).toBeTruthy()
  })

  /** Both marks stay. A single icon showed only where you would land, so nothing
      said a second view existed until you pressed it. */
  it("still shows both views it stands between", () => {
    show("source")

    expect(screen.getByRole("button", { name: "Formatted preview" }).querySelectorAll("svg").length).toBe(2)
  })
})
