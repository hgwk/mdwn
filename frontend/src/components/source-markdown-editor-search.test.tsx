// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"

function openSearch() {
  const view = render(
    <SourceMarkdownEditor documentSession={1} content={"alpha beta\nalpha again\n"} onChange={() => {}} />,
  )
  const content = view.container.querySelector<HTMLElement>(".cm-content")!
  fireEvent.keyDown(content, { key: "f", ctrlKey: true })
  return view
}

/** The panel is CodeMirror's, and so were its words: next, previous, all,
    regexp, by word. The app writes sentences everywhere else, and "all" on its
    own is what a screen reader reads out - all of what is never said. The
    behaviour is unchanged; only the strings are the app's own now. */
describe("the find panel", () => {
  afterEach(cleanup)

  it("uses the app's words rather than CodeMirror's defaults", () => {
    const view = openSearch()
    const panel = view.container.querySelector(".cm-panel")

    expect(panel).not.toBeNull()
    const named = [...panel!.querySelectorAll("button")]
      .filter((button) => button.textContent !== "\u00d7")
      .map((button) => button.textContent)
    expect(named).toEqual(["Next", "Previous", "Select all matches", "Replace", "Replace all"])

    // The close button is drawn as a glyph, so its name is the only thing a
    // screen reader has to go on.
    const close = panel!.querySelector('button[aria-label]')
    expect(close?.getAttribute("aria-label")).toBe("Close find")
  })

  it("names the two options in words instead of jargon", () => {
    const view = openSearch()
    const labels = [...view.container.querySelectorAll(".cm-panel label")].map((label) => label.textContent)

    expect(labels).toEqual(["Match case", "Regular expression", "Whole words only"])
  })
})

/** The panel is a way into the document as well as around it: it carries Replace
    and Replace all. MDWN's own paste and drop handlers both had to be taught to
    check state.readOnly - they wrote into a document the reader was not allowed
    to edit - so the same question is worth asking here, and the answer comes
    from CodeMirror rather than from us: a read-only editor gets a find panel with
    no replace field and no replace buttons at all. Pinned because it is the kind
    of thing a later search() configuration could quietly take away. */
it("offers no way to replace while the document is read-only", () => {
  const view = render(
    <SourceMarkdownEditor documentSession={1} content={"alpha beta\nalpha again\n"} onChange={() => {}} readOnly />,
  )
  const content = view.container.querySelector<HTMLElement>(".cm-content")!
  fireEvent.keyDown(content, { key: "f", ctrlKey: true })

  const panel = view.container.querySelector(".cm-panel")!
  expect(panel.querySelector("input[name=replace]")).toBeNull()
  const named = [...panel.querySelectorAll("button")].map((button) => button.textContent)
  expect(named).not.toContain("Replace")
  expect(named).not.toContain("Replace all")
  // Still searchable: read-only takes away the writing, not the finding.
  expect(panel.querySelector("input[name=search]")).not.toBeNull()
})
