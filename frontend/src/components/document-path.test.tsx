// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { DocumentPath } from "@/components/document-path"

/** The accessible text says where the document is; it does not offer to open it.
    It used to read "Open document location: …", which was the only text a screen
    reader got here - and there is nothing in this footer to open it with. The
    component's own note says as much: it answers "where am I", nothing more. */
describe("DocumentPath", () => {
  afterEach(cleanup)

  it("offers no action, because it has none to offer", () => {
    const view = render(<DocumentPath workspacePath="/w" documentPath="/w/notes/daily.md" />)

    expect(view.container.querySelector("a,button,[tabindex],[role=button]")).toBeNull()
    expect(view.container.textContent).not.toMatch(/\bOpen\b/)
  })

  it("exposes one readable location without creating a navigation landmark", () => {
    const view = render(<DocumentPath workspacePath="/w" documentPath="/w/notes/daily.md" />)

    expect(screen.getByText("Document location: notes / daily.md")).toBeTruthy()
    expect(view.container.querySelector("nav")).toBeNull()
    expect(view.container.firstElementChild?.getAttribute("title")).toBe("/w/notes/daily.md")
  })

  it("keeps the complete accessible location when the visual path is shortened", () => {
    render(<DocumentPath workspacePath="/w" documentPath="/w/a/b/c/d/e/note.md" />)

    expect(screen.getByText("Document location: a / b / c / d / e / note.md")).toBeTruthy()
  })
})
