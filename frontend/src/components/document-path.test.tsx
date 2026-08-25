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

  /** The note above says this footer always carries the real file name, and at
      the narrowest window MDWN allows it did not: measured with the sidebar at
      its widest, the three parts of a deep path shared 158px equally and the
      document's own name got 50 of them - unreadable, in the one place that
      promises to say it. The folders give way first now, and the name only when
      it alone cannot fit. */
  it("gives the folders away before the file name", () => {
    render(<DocumentPath workspacePath="/w" documentPath="/w/one/two/note.md" />)

    const name = screen.getByText("note.md")
    expect(name.className).toContain("shrink-0")
    expect(name.className).toContain("max-w-full")
  })

  /** One run rather than one span each: shrunk separately they collapsed to
      nothing while their separators stayed, so a narrow window showed arrows
      pointing at folders that had been dropped. */
  it("keeps the folders above it as a single shrinking run", () => {
    render(<DocumentPath workspacePath="/w" documentPath="/w/one/two/note.md" />)

    const folders = screen.getByText("one › two")
    expect(folders.className).toContain("truncate")
    expect(folders.className).not.toContain("shrink-0")
  })
})
