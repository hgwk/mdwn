// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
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
    render(<SourceMarkdownEditor documentSession={1} content="# Note" onChange={() => {}} />)

    expect(screen.getByRole("textbox", { name: "Markdown source" })).toBeTruthy()
  })

  it("makes both the editor state and DOM non-editable while a guarded action runs", () => {
    const view = render(<SourceMarkdownEditor documentSession={1} content="# Note" onChange={() => {}} readOnly />)
    const editor = editorFrom(view.container)

    expect(editor.state.facet(EditorState.readOnly)).toBe(true)
    expect(editor.contentDOM.getAttribute("contenteditable")).toBe("false")

    view.rerender(<SourceMarkdownEditor documentSession={1} content="# Note" onChange={() => {}} />)
    expect(editor.state.facet(EditorState.readOnly)).toBe(false)
    expect(editor.contentDOM.getAttribute("contenteditable")).toBe("true")
  })

  it("reports no edit when a document uses CRLF line endings", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor documentSession={1} content={"# Windows note\r\n\r\nalpha\r\nbeta\r\n"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
    expect(editorFrom(view.container).state.lineBreak).toBe("\r\n")
  })

  /** One Windows line pasted into a Unix file used to make CRLF the separator,
      turning every other line break into a character inside one huge line. */
  it("splits on the ending most of the document uses", () => {
    const onChange = vi.fn()
    const content = "one\ntwo\nthree\r\nfour\nfive\n"
    const view = render(<SourceMarkdownEditor documentSession={1} content={content} onChange={onChange} />)

    const editor = editorFrom(view.container)
    expect(onChange).not.toHaveBeenCalled()
    expect(editor.state.lineBreak).toBe("\n")
    expect(editor.state.doc.lines).toBe(6)
    expect(editor.state.doc.sliceString(0, editor.state.doc.length, editor.state.lineBreak)).toBe(content)
  })

  it("reports no edit when a document uses LF line endings", () => {
    const onChange = vi.fn()
    render(<SourceMarkdownEditor documentSession={1} content={"alpha\nbeta\n"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
  })

  it("reports no edit when a document uses bare CR line endings", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor documentSession={1} content={"alpha\rbeta\r"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
    expect(editorFrom(view.container).state.lineBreak).toBe("\r")
  })

  it("synchronizes external content without reporting it as an edit", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor documentSession={1} content={"old\r\ncontent\r\n"} onChange={onChange} />)

    view.rerender(<SourceMarkdownEditor documentSession={1} content={"the version\non disk\n"} onChange={onChange} />)

    expect(onChange).not.toHaveBeenCalled()
    expect(editorFrom(view.container).state.lineBreak).toBe("\n")
  })

  it("uses the externally replaced document's separator for subsequent input", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor documentSession={1} content={"Windows\r\nnote"} onChange={onChange} />)
    view.rerender(<SourceMarkdownEditor documentSession={1} content={"Unix\nnote"} onChange={onChange} />)

    const editor = editorFrom(view.container)
    editor.dispatch({ changes: { from: editor.state.doc.length, insert: "\nnext" } })

    expect(onChange).toHaveBeenLastCalledWith("Unix\nnote\nnext")
  })

  it("preserves mixed line-ending bytes during an external replacement", () => {
    const onChange = vi.fn()
    const view = render(<SourceMarkdownEditor documentSession={1} content="initial" onChange={onChange} />)
    view.rerender(<SourceMarkdownEditor documentSession={1} content={"one\r\ntwo\nthree\r"} onChange={onChange} />)

    const editor = editorFrom(view.container)
    editor.dispatch({ changes: { from: editor.state.doc.length, insert: "tail" } })

    expect(onChange).toHaveBeenLastCalledWith("one\r\ntwo\nthree\rtail")
  })

  /** The pane that arrives takes the focus, which is right when nothing holds it
      and wrong when something does. Measured in the running app twice: the focus
      was on the footer's view switch, and on the comparison's Done, and both
      times this editor pulled it into the document - so the next press of the
      same key typed a space into a file the reader had not chosen to edit. The
      formatted preview beside it has always asked first. */
  it("does not take the focus from something that already has it", async () => {
    const holder = document.createElement("button")
    document.body.append(holder)
    holder.focus()

    render(<SourceMarkdownEditor documentSession={1} content="# Heading" onChange={() => {}} />)
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Markdown source" })).toBeTruthy())

    expect(document.activeElement).toBe(holder)
    holder.remove()
  })

  // And still takes it when nothing does, which is what opening a document means.
  it("takes the focus when nothing else holds it", async () => {
    render(<SourceMarkdownEditor documentSession={1} content="# Heading" onChange={() => {}} />)

    const editor = await waitFor(() => screen.getByRole("textbox", { name: "Markdown source" }))
    expect(document.activeElement).toBe(editor)
  })
})

function editorFrom(container: HTMLElement): EditorView {
  const editorElement = container.querySelector<HTMLElement>(".cm-editor")
  if (!editorElement) throw new Error("CodeMirror did not mount")
  const editor = EditorView.findFromDOM(editorElement)
  if (!editor) throw new Error("CodeMirror view was not found")
  return editor
}
