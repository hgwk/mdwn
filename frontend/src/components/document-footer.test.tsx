// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { DocumentFooter } from "@/components/document-footer"

function show(content = "", documentPath = "/w/note.md") {
  return (
    <DocumentFooter
      workspacePath="/w"
      documentPath={documentPath}
      content={content}
      saveState="Saved"
      comparable={false}
      onCompare={() => {}}
    />
  )
}

describe("the document footer", () => {
  afterEach(cleanup)

  /** One surface writes and reads the document now, so nothing here switches
      between two views of it. */
  it("offers no switch between views", () => {
    render(show())

    expect(screen.queryByRole("button", { name: "Formatted preview" })).toBeNull()
  })

  it("reports how many words and characters the document holds", () => {
    render(show("# One\n\ntwo three"))

    expect(screen.getByText("3 words · 14 characters")).toBeTruthy()
  })

  it("says one word, not one words", () => {
    render(show("hello"))

    expect(screen.getByText("1 word · 5 characters")).toBeTruthy()
  })

  it("counts the next document at once when the tab changes", () => {
    const view = render(show("one"))
    view.rerender(show("two words", "/w/other.md"))

    expect(screen.getByText("2 words · 9 characters")).toBeTruthy()
  })
})
