// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"

function show() {
  const view = render(
    <>
      <button type="button" id="the-tab" role="tab">note</button>
      <div role="tabpanel" aria-labelledby="the-tab">
        <SourceMarkdownEditor documentSession={1} content={"alpha\nbravo\n"} onChange={() => {}} />
      </div>
    </>,
  )
  const content = view.container.querySelector<HTMLElement>(".cm-content")!
  return { ...view, content, tab: view.container.querySelector<HTMLElement>("#the-tab")! }
}

/** Tab indents in this editor, which is what a Markdown writer wants and also
    means Tab no longer moves focus - in both directions, because Shift+Tab
    dedents. Measured in the app: three presses of Tab put six spaces in the
    document and left focus on the editor, and Escape did nothing, so a reader
    who arrived here by keyboard could not get back to the tab bar, the sidebar,
    the theme toggle or the footer. Escape is the documented way out of a trap
    like this, and the panel already names its own tab through aria-labelledby,
    so the editor can find where to send focus without being told. */
describe("leaving the editor by keyboard", () => {
  afterEach(cleanup)

  it("hands focus to the tab that names this document", () => {
    const { content, tab } = show()
    content.focus()

    fireEvent.keyDown(content, { key: "Escape" })

    expect(document.activeElement).toBe(tab)
  })

  it("does not change the document on the way out", () => {
    const { content } = show()
    content.focus()

    fireEvent.keyDown(content, { key: "Escape" })

    expect(content.textContent).toContain("alpha")
    expect(content.textContent).not.toContain("  ")
  })

  it("says how to leave, as a description rather than as its name", () => {
    const { content } = show()

    expect(content.getAttribute("aria-label")).toBe("Markdown source")
    const describedBy = content.getAttribute("aria-describedby")!
    expect(document.getElementById(describedBy)?.textContent).toBe("Press Escape to leave the editor.")
  })

  it("stays put when there is no tab to go back to", () => {
    const view = render(
      <SourceMarkdownEditor documentSession={1} content={"alpha\n"} onChange={() => {}} />,
    )
    const content = view.container.querySelector<HTMLElement>(".cm-content")!
    content.focus()

    fireEvent.keyDown(content, { key: "Escape" })

    expect(document.activeElement).toBe(content)
  })
})
