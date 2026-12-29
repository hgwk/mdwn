// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { TabBar } from "@/components/tab-bar"
import type { DocumentSession } from "@/types"

function documents(dirty: boolean): DocumentSession[] {
  return [
    { name: "alpha.md", path: "/w/alpha.md", content: "", version: "v1", dirty },
    { name: "bravo.md", path: "/w/bravo.md", content: "", version: "v1", dirty: false },
  ] as DocumentSession[]
}

function show(dirty: boolean) {
  return render(
    <TabBar onMove={() => {}}
      documents={documents(dirty)}
      activePath="/w/bravo.md"
      onActivate={() => {}}
      onClose={() => {}}
    />,
  )
}

/** A document with edits not yet on disk carries a dot on its tab, and the dot is
    aria-hidden, so it was the one state in the tab bar told to a single sense.
    It matters because closing such a tab is what raises "Close without saving?" -
    a reader who cannot see the dot has no way to know which tab that will be, and
    the footer's save state speaks only for the document in front of them. */
describe("a tab whose document has unsaved edits", () => {
  afterEach(cleanup)

  it("says so in its name", () => {
    show(true)

    expect(screen.getByRole("tab", { name: "alpha, unsaved changes" })).toBeTruthy()
  })

  it("keeps the visible label inside the name, so speaking it still works", () => {
    show(true)

    const tab = screen.getByRole("tab", { name: "alpha, unsaved changes" })
    expect(tab.textContent).toBe("alpha")
  })

  it("says nothing extra once the document has reached disk", () => {
    show(false)

    expect(screen.getByRole("tab", { name: "alpha" })).toBeTruthy()
  })
})
