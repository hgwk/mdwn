// @vitest-environment jsdom
import { EditorView } from "@codemirror/view"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"

/** The bytes on disk are the source of truth. CodeMirror splits a document on
    any of \n, \r\n and \r and rejoins it with \n, so a file authored on Windows
    comes back out of the editor with every line ending changed. With a debounced
    autosave behind it, that means opening such a file rewrites it - no edit, no
    prompt, and the indicator is back to "Saved" before anyone could see it. */
describe("the source editor", () => {
  afterEach(cleanup)

  it("names the editable source surface", () => {
    render(<SourceMarkdownEditor content="# Note" onChange={() => {}} />)

    expect(screen.getByRole("textbox", { name: "Markdown source" })).toBeTruthy()
  })

  it("reports no edit when a document uses CRLF line endings", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor content={"# Windows note\r\n\r\nalpha\r\nbeta\r\n"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
    expect(editorFrom(view.container).state.lineBreak).toBe("\r\n")
  })

  it("reports no edit when a document uses LF line endings", () => {
    const onChange = vi.fn()
    render(<SourceMarkdownEditor content={"alpha\nbeta\n"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
  })

  it("reports no edit when a document uses bare CR line endings", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor content={"alpha\rbeta\r"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
    expect(editorFrom(view.container).state.lineBreak).toBe("\r")
  })

  it("synchronizes external content without reporting it as an edit", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor content={"old\r\ncontent\r\n"} onChange={onChange} />)

    view.rerender(<SourceMarkdownEditor content={"the version\non disk\n"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
    expect(editorFrom(view.container).state.lineBreak).toBe("\n")
  })

  it("uses the externally replaced document's separator for subsequent input", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor content={"Windows\r\nnote"} onChange={onChange} />)
    view.rerender(<SourceMarkdownEditor content={"Unix\nnote"} onChange={onChange} />)

    const editor = editorFrom(view.container)
    editor.dispatch({ changes: { from: editor.state.doc.length, insert: "\nnext" } })

    expect(onChange).toHaveBeenLastCalledWith("Unix\nnote\nnext")
  })

  it("preserves mixed line-ending bytes during an external replacement", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor content="initial" onChange={onChange} />)
    view.rerender(<SourceMarkdownEditor content={"one\r\ntwo\nthree\r"} onChange={onChange} />)

    const editor = editorFrom(view.container)
    editor.dispatch({ changes: { from: editor.state.doc.length, insert: "tail" } })

    expect(onChange).toHaveBeenLastCalledWith("one\r\ntwo\nthree\rtail")
  })
})

function editorFrom(container: HTMLElement): EditorView {
  const editorElement = container.querySelector<HTMLElement>(".cm-editor")
  if (!editorElement) throw new Error("CodeMirror did not mount")
  const editor = EditorView.findFromDOM(editorElement)
  if (!editor) throw new Error("CodeMirror view was not found")
  return editor
}
