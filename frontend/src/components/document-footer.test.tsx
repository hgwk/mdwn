// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { DocumentFooter } from "@/components/document-footer"

function show(content = "", documentPath = "/w/note.md", outside: { count?: number; onCompare?: () => void; onClear?: () => void } = {}) {
  return (
    <DocumentFooter
      workspacePath="/w"
      documentPath={documentPath}
      content={content}
      saveState="Saved"
      comparable={false}
      onCompare={() => {}}
      outsideChangeCount={outside.count ?? 0}
      onCompareChanges={outside.onCompare ?? (() => {})}
      onClearChanges={outside.onClear ?? (() => {})}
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

  it("says how many places changed outside, and offers the text before and to be done with it", () => {
    const [onCompare, onClear] = [vi.fn(), vi.fn()]
    const view = render(show("text"))
    expect(screen.queryByText(/outside/)).toBeNull()

    view.rerender(show("text", "/w/note.md", { count: 3, onCompare, onClear }))

    expect(screen.getByRole("status").textContent).toBe("3 changes made outside MDWN")
    fireEvent.click(screen.getByText("3 outside changes"))
    expect(onCompare).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole("button", { name: "Clear change marks" }))
    expect(onClear).toHaveBeenCalledOnce()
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

  it("never shows the last document's count under a long one's name", async () => {
    const view = render(show("one"))
    view.rerender(show("word ".repeat(50_000), "/w/long.md"))

    expect(screen.queryByText(/\d words? ·/)).toBeNull()
    await waitFor(() => expect(screen.getByText("50,000 words · 250,000 characters")).toBeTruthy())
  })
})
