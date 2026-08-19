// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { MarkdownEditor } from "@/components/markdown-editor"

describe("the formatted editor", () => {
  afterEach(cleanup)

  it("shows content replaced from outside, so resolving a conflict is not undone", async () => {
    const view = render(<MarkdownEditor content="mine" onChange={() => {}} mode="formatted" />)
    await waitFor(() => expect(view.container.textContent).toContain("mine"))

    view.rerender(<MarkdownEditor content="the version on disk" onChange={() => {}} mode="formatted" />)

    await waitFor(() => expect(view.container.textContent).toContain("the version on disk"))
    expect(view.container.textContent).not.toContain("mine")
  })
})
