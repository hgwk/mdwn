// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { EmptyDocumentPanel } from "@/components/empty-document-panel"

/** Closing the last document unmounts the editor and the document footer, and
    whichever of them held the keyboard landed on <body>: the next Tab started
    over from the top of the window and a screen reader lost its place. Nothing
    remains in the panel to hold focus, so the panel takes it.

    The message also told the reader to use a sidebar that may not be on screen. */
describe("the empty document panel", () => {
  afterEach(cleanup)

  it("takes the keyboard when nothing else holds it", () => {
    render(<EmptyDocumentPanel sidebarOpen />)

    expect(document.activeElement).toBe(screen.getByRole("note"))
  })

  it("leaves the keyboard alone when something else already has it", () => {
    const elsewhere = document.createElement("button")
    document.body.appendChild(elsewhere)
    elsewhere.focus()

    render(<EmptyDocumentPanel sidebarOpen />)

    expect(document.activeElement).toBe(elsewhere)
    elsewhere.remove()
  })

  it("does not point at a sidebar that is not on screen", () => {
    render(<EmptyDocumentPanel sidebarOpen={false} />)

    expect(screen.getByRole("note").textContent).not.toMatch(/from the sidebar/i)
    expect(screen.getByRole("note").textContent).toMatch(/show the sidebar/i)
  })

  it("does not send the reader to choose from a folder with nothing in it", () => {
    render(<EmptyDocumentPanel sidebarOpen noDocuments />)

    expect(screen.getByRole("note").textContent).toMatch(/no Markdown documents yet · .*N makes one/)
  })

  it("points at the sidebar when it is on screen", () => {
    render(<EmptyDocumentPanel sidebarOpen />)

    expect(screen.getByRole("note").textContent).toMatch(/from the sidebar/i)
  })
})
