// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"

/** The bytes on disk are the source of truth. CodeMirror splits a document on
    any of \n, \r\n and \r and rejoins it with \n, so a file authored on Windows
    comes back out of the editor with every line ending changed. With a debounced
    autosave behind it, that means opening such a file rewrites it - no edit, no
    prompt, and the indicator is back to "Saved" before anyone could see it. */
describe("the source editor", () => {
  afterEach(cleanup)

  it("reports no edit when a document uses CRLF line endings", () => {
    const onChange = vi.fn()
    render(<SourceMarkdownEditor content={"# Windows note\r\n\r\nalpha\r\nbeta\r\n"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
  })

  it("reports no edit when a document uses LF line endings", () => {
    const onChange = vi.fn()
    render(<SourceMarkdownEditor content={"alpha\nbeta\n"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
  })

  it("reports no edit when a document uses bare CR line endings", () => {
    const onChange = vi.fn()
    render(<SourceMarkdownEditor content={"alpha\rbeta\r"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
  })
})
