// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { MarkdownEditor } from "@/components/markdown-editor"

/** The preview already says what to do when it cannot be built: "The formatted
    view could not be opened. Your text is unchanged - switch to the source view
    to read and edit it." That fires when creating the preview rejects, and a
    renderer that throws while React is drawing does not go through there - it
    escapes to window.onerror.
 *
 *  Measured in the running app on a document of three thousand nested block
 *  quotes: "Uncaught RangeError: Maximum call stack size exceeded", and the pane
 *  went blank. No message, no strip, nothing to say the document had any text in
 *  it. The depth is absurd and the mechanism is not: any render that throws left
 *  the reader looking at an empty pane. */
describe("a formatted view the renderer cannot draw", () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  const deeplyNested = (depth: number) => `# deep\n\n${">".repeat(depth)} text\n`

  it("says so rather than showing an empty pane", async () => {
    // jsdom's stack is smaller than a browser's, so this overflows there too.
    // Kept well past the depth that renders correctly - a thousand levels does.
    render(
      <MarkdownEditor documentSession={1} content={deeplyNested(40000)} mode="formatted" onChange={() => {}} />,
    )

    // Captured inside the wait. The pane is being torn down around this, and
    // both a node held from an earlier tick and the document read a line later
    // came back empty.
    let said = ""
    await waitFor(() => {
      said = document.body.textContent ?? ""
      expect(said).toContain("could not be opened")
    }, { timeout: 5000 })

    // The whole sentence, because the useful half is the second one.
    expect(said).toContain("Your text is unchanged")
    expect(said).toContain("switch to the source view")
  })

  it("draws a depth it can manage without complaining", async () => {
    const view = render(
      <MarkdownEditor documentSession={1} content={deeplyNested(50)} mode="formatted" onChange={() => {}} />,
    )

    await waitFor(() => {
      const pane = view.container.querySelector(".mdwn-preview-pane")
      if (!pane?.textContent?.includes("text")) throw new Error("not drawn yet")
    })
    expect(screen.queryByText(/could not be opened/i)).toBeNull()
  })

  /** The first drawing is not the only one. A document whose content changes
      under an open preview - taking the version on disk after a conflict does
      exactly that - is redrawn into the same root, so the boundary has to be
      standing for that too and not only for the mount. */
  it("says so when a redraw is the one it cannot manage", async () => {
    const view = render(
      <MarkdownEditor documentSession={1} content={deeplyNested(50)} mode="formatted" onChange={() => {}} />,
    )
    await waitFor(() => {
      const pane = view.container.querySelector(".mdwn-preview-pane")
      if (!pane?.textContent?.includes("text")) throw new Error("not drawn yet")
    })

    view.rerender(
      <MarkdownEditor documentSession={1} content={deeplyNested(40000)} mode="formatted" onChange={() => {}} />,
    )

    let said = ""
    await waitFor(() => {
      said = document.body.textContent ?? ""
      expect(said).toContain("could not be opened")
    }, { timeout: 5000 })
    expect(said).toContain("switch to the source view")
  })
})
