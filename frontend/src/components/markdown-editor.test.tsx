// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import * as createEditor from "@/editor/create-editor"
import { MarkdownEditor } from "@/components/markdown-editor"

/** This file carries MDWN's product boundary: the bytes on disk are the source
    of truth, so the formatted view must never be able to write. the renderer's
    serializer normalizes valid Markdown - list markers, hard breaks, reference
    links - so the guard is that the preview cannot emit a change at all, and is
    not editable. A round-trip assertion cannot guard this: the preview keeps its
    source as a plain field outside the document model, so comparing it to the
    input passes no matter what the serializer would have done. */
describe("the formatted editor", () => {
  afterEach(cleanup)

  it("shows external replacement without reporting an edit", async () => {
    const onChange = vi.fn()
    const view = render(<MarkdownEditor documentSession={1} content="mine" onChange={onChange} mode="formatted" />)
    await waitFor(() => expect(view.container.textContent).toContain("mine"))

    view.rerender(<MarkdownEditor documentSession={1} content="the version on disk" onChange={onChange} mode="formatted" />)

    await waitFor(() => expect(view.container.textContent).toContain("the version on disk"))
    expect(view.container.textContent).not.toContain("mine")
    expect(onChange).not.toHaveBeenCalled()
    expect(view.container.querySelector("[contenteditable='false']")).not.toBeNull()
  })

  /** The table affordance was patched onto the DOM after the renderer had run,
      which only works if the render has actually happened by then. It is asked
      for synchronously, and React refuses that from inside an effect - "React
      cannot flush when React is already rendering", printed into the test output
      on this very path for who knows how long. So the pass read the previous
      document, and a table arriving in replaced content was left unreachable:
      no tab stop, no name, and it is the only way a reader without a pointer can
      scroll one sideways.

      Rendered as part of the table now rather than patched on afterwards, so
      there is no moment to be early for. */
  it("gives a table arriving in replaced content its keyboard affordance", async () => {
    const view = render(
      <MarkdownEditor documentSession={1} content="just words" onChange={() => {}} mode="formatted" />,
    )
    await waitFor(() => expect(view.container.textContent).toContain("just words"))

    view.rerender(
      <MarkdownEditor
        documentSession={1}
        content={"| a | b |\n| --- | --- |\n| 1 | 2 |\n"}
        onChange={() => {}}
        mode="formatted"
      />,
    )

    const table = await waitFor(() => {
      const found = view.container.querySelector("table")
      expect(found).not.toBeNull()
      return found!
    })
    expect(table.getAttribute("tabindex")).toBe("0")
    expect(table.getAttribute("aria-label")).toContain("arrow keys")
  })

  it("uses the latest content when props change while the preview initializes", async () => {
    const onChange = vi.fn()
    const view = render(<MarkdownEditor documentSession={1} content="stale initial value" onChange={onChange} mode="formatted" />)

    view.rerender(<MarkdownEditor documentSession={1} content="latest value" onChange={onChange} mode="formatted" />)

    await waitFor(() => expect(view.container.textContent).toContain("latest value"))
    expect(view.container.textContent).not.toContain("stale initial value")
    expect(onChange).not.toHaveBeenCalled()
  })

  it("says so when the preview cannot be opened, rather than showing nothing", async () => {
    const failing = vi.spyOn(createEditor, "createMarkdownPreview")
    failing.mockImplementation(() => { throw new Error("the preview could not start") })

    const view = render(<MarkdownEditor documentSession={1} content="# hidden" onChange={() => {}} mode="formatted" />)

    // A blank pane with no explanation reads as a document that lost its text.
    await waitFor(() => expect(view.container.textContent).toMatch(/could not be opened/i))
    failing.mockRestore()
  })
})
