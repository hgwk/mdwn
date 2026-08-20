// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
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
    render(<SourceMarkdownEditor documentPath="/w/case-1.md" content="# Note" onChange={() => {}} />)

    expect(screen.getByRole("textbox", { name: "Markdown source" })).toBeTruthy()
  })

  it("makes both the editor state and DOM non-editable while a guarded action runs", () => {
    const view = render(<SourceMarkdownEditor documentPath="/w/case-2.md" content="# Note" onChange={() => {}} readOnly />)
    const editor = editorFrom(view.container)

    expect(editor.state.facet(EditorState.readOnly)).toBe(true)
    expect(editor.contentDOM.getAttribute("contenteditable")).toBe("false")

    view.rerender(<SourceMarkdownEditor documentPath="/w/case-2.md" content="# Note" onChange={() => {}} />)
    expect(editor.state.facet(EditorState.readOnly)).toBe(false)
    expect(editor.contentDOM.getAttribute("contenteditable")).toBe("true")
  })

  it("reports no edit when a document uses CRLF line endings", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor documentPath="/w/case-3.md" content={"# Windows note\r\n\r\nalpha\r\nbeta\r\n"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
    expect(editorFrom(view.container).state.lineBreak).toBe("\r\n")
  })

  it("reports no edit when a document uses LF line endings", () => {
    const onChange = vi.fn()
    render(<SourceMarkdownEditor documentPath="/w/case-4.md" content={"alpha\nbeta\n"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
  })

  it("reports no edit when a document uses bare CR line endings", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor documentPath="/w/case-5.md" content={"alpha\rbeta\r"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
    expect(editorFrom(view.container).state.lineBreak).toBe("\r")
  })

  it("synchronizes external content without reporting it as an edit", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor documentPath="/w/case-6.md" content={"old\r\ncontent\r\n"} onChange={onChange} />)

    view.rerender(<SourceMarkdownEditor documentPath="/w/case-6.md" content={"the version\non disk\n"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
    expect(editorFrom(view.container).state.lineBreak).toBe("\n")
  })

  it("uses the externally replaced document's separator for subsequent input", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor documentPath="/w/case-7.md" content={"Windows\r\nnote"} onChange={onChange} />)
    view.rerender(<SourceMarkdownEditor documentPath="/w/case-7.md" content={"Unix\nnote"} onChange={onChange} />)

    const editor = editorFrom(view.container)
    editor.dispatch({ changes: { from: editor.state.doc.length, insert: "\nnext" } })

    expect(onChange).toHaveBeenLastCalledWith("Unix\nnote\nnext")
  })

  it("preserves mixed line-ending bytes during an external replacement", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor documentPath="/w/case-8.md" content="initial" onChange={onChange} />)
    view.rerender(<SourceMarkdownEditor documentPath="/w/case-8.md" content={"one\r\ntwo\nthree\r"} onChange={onChange} />)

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
