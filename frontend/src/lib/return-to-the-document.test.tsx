// @vitest-environment jsdom
import { useState } from "react"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { useReturnToTheDocument } from "@/lib/field-refusal"

afterEach(cleanup)

/** The other half of the same problem. useFocusWhileWorking covers a button
    that is disabled; dismissing a strip removes the button for good, so there is
    nothing left to give the focus back to. Measured in the running app with real
    keystrokes: typing in a document, hitting a save failure, pressing the
    strip's Dismiss left the active element on <body>, and one Tab from there
    went to "New document" in the sidebar - the reader's place in their own text
    was gone. */
describe("a strip the reader dismisses", () => {
  function Pane({ pane }: { pane: "source" | "formatted" }) {
    const [shown, setShown] = useState(true)
    const [region, returnToTheDocument] = useReturnToTheDocument<HTMLDivElement>()
    return (
      <div>
        {shown && (
          <button
            type="button"
            aria-label="Dismiss save failure"
            onClick={() => { returnToTheDocument(); setShown(false) }}
          >
            x
          </button>
        )}
        <div ref={region}>
          <button type="button" tabIndex={0}>A button above the text</button>
          {pane === "source"
            ? <div contentEditable aria-label="Markdown source" suppressContentEditableWarning />
            : <div tabIndex={0} aria-label="Formatted Markdown preview" />}
        </div>
      </div>
    )
  }

  it("hands the focus to the text the strip sat above", () => {
    render(<Pane pane="source" />)
    const dismiss = screen.getByRole("button", { name: "Dismiss save failure" })
    dismiss.focus()

    fireEvent.click(dismiss)

    expect(document.activeElement).toBe(screen.getByLabelText("Markdown source"))
  })

  it("hands it to the formatted pane when that is the one in front", () => {
    render(<Pane pane="formatted" />)

    fireEvent.click(screen.getByRole("button", { name: "Dismiss save failure" }))

    expect(document.activeElement).toBe(screen.getByLabelText("Formatted Markdown preview"))
  })

  /** The strip is dismissed before the focus is moved in the other order, and
      then there is a moment with nobody holding it. This is the ordering, not a
      preference. */
  it("never leaves the focus on the body in between", () => {
    render(<Pane pane="source" />)
    const seen: string[] = []
    document.addEventListener("focusout", () => seen.push(document.activeElement?.tagName ?? "none"), true)

    fireEvent.click(screen.getByRole("button", { name: "Dismiss save failure" }))

    expect(seen).not.toContain("BODY")
    expect(document.activeElement).not.toBe(document.body)
  })
})
