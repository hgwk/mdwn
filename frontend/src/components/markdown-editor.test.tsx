// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { MarkdownEditor } from "@/components/markdown-editor"

describe("the formatted editor", () => {
  afterEach(cleanup)

  it("shows external replacement without reporting an edit", async () => {
    const onChange = vi.fn()
    const view = render(<MarkdownEditor content="mine" onChange={onChange} mode="formatted" />)
    await waitFor(() => expect(view.container.textContent).toContain("mine"))

    view.rerender(<MarkdownEditor content="the version on disk" onChange={onChange} mode="formatted" />)

    await waitFor(() => expect(view.container.textContent).toContain("the version on disk"))
    expect(view.container.textContent).not.toContain("mine")
    expect(onChange).not.toHaveBeenCalled()
    expect(view.container.querySelector("[contenteditable='false']")).not.toBeNull()
  })

  it("uses the latest content when props change while the preview initializes", async () => {
    const onChange = vi.fn()
    const view = render(<MarkdownEditor content="stale initial value" onChange={onChange} mode="formatted" />)

    view.rerender(<MarkdownEditor content="latest value" onChange={onChange} mode="formatted" />)

    await waitFor(() => expect(view.container.textContent).toContain("latest value"))
    expect(view.container.textContent).not.toContain("stale initial value")
    expect(onChange).not.toHaveBeenCalled()
  })
})
