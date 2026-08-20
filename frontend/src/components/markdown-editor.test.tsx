// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import * as createEditor from "@/editor/create-editor"
import { MarkdownEditor } from "@/components/markdown-editor"

/** This file carries MDWN's product boundary: the bytes on disk are the source
    of truth, so the formatted view must never be able to write. Milkdown's
    serializer normalizes valid Markdown - list markers, hard breaks, reference
    links - so the guard is that the preview cannot emit a change at all, and is
    not editable. A round-trip assertion cannot guard this: the preview keeps its
    source as a plain field outside the document model, so comparing it to the
    input passes no matter what the serializer would have done. */
describe("the formatted editor", () => {
  afterEach(cleanup)

  it("shows external replacement without reporting an edit", async () => {
    const onChange = vi.fn()
    const view = render(<MarkdownEditor documentPath="/w/markdown-editor-1.md" content="mine" onChange={onChange} mode="formatted" />)
    await waitFor(() => expect(view.container.textContent).toContain("mine"))

    view.rerender(<MarkdownEditor documentPath="/w/markdown-editor-1.md" content="the version on disk" onChange={onChange} mode="formatted" />)

    await waitFor(() => expect(view.container.textContent).toContain("the version on disk"))
    expect(view.container.textContent).not.toContain("mine")
    expect(onChange).not.toHaveBeenCalled()
    expect(view.container.querySelector("[contenteditable='false']")).not.toBeNull()
  })

  it("uses the latest content when props change while the preview initializes", async () => {
    const onChange = vi.fn()
    const view = render(<MarkdownEditor documentPath="/w/markdown-editor-2.md" content="stale initial value" onChange={onChange} mode="formatted" />)

    view.rerender(<MarkdownEditor documentPath="/w/markdown-editor-2.md" content="latest value" onChange={onChange} mode="formatted" />)

    await waitFor(() => expect(view.container.textContent).toContain("latest value"))
    expect(view.container.textContent).not.toContain("stale initial value")
    expect(onChange).not.toHaveBeenCalled()
  })

  it("says so when the preview cannot be opened, rather than showing nothing", async () => {
    const failing = vi.spyOn(createEditor, "createMarkdownPreview")
    failing.mockImplementation(() => { throw new Error("the preview could not start") })

    const view = render(<MarkdownEditor documentPath="/w/markdown-editor-3.md" content="# hidden" onChange={() => {}} mode="formatted" />)

    // A blank pane with no explanation reads as a document that lost its text.
    await waitFor(() => expect(view.container.textContent).toMatch(/could not be opened/i))
    failing.mockRestore()
  })
})
