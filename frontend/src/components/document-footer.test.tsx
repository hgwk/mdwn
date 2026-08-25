// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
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

  /** Measured in the running app: focus was on this control, Space switched the
      view, and the source editor took the focus as it mounted - so a second Space,
      pressed to switch back, typed a space into the document instead. A control
      the reader is operating keeps its focus. */
  it("keeps the focus when the view it switches to takes it away", async () => {
    const thief = document.createElement("input")
    document.body.append(thief)
    show("source", async () => { thief.focus() })
    const toggle = screen.getByRole("button", { name: "Formatted preview" })
    toggle.focus()

    fireEvent.click(toggle)
    await waitFor(() => expect(document.activeElement).toBe(toggle))

    thief.remove()
  })

  /** Only when it had the focus to begin with. A press with the mouse leaves the
      reader wherever they were - in the document, most likely - and pulling them
      onto a footer control would be worse than doing nothing. */
  it("does not reach for the focus when it never had it", async () => {
    const elsewhere = document.createElement("input")
    document.body.append(elsewhere)
    show("source", async () => {})
    elsewhere.focus()

    fireEvent.click(screen.getByRole("button", { name: "Formatted preview" }))
    await Promise.resolve()

    expect(document.activeElement).toBe(elsewhere)
    elsewhere.remove()
  })
})
