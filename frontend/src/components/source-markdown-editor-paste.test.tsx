// @vitest-environment jsdom
import { EditorView } from "@codemirror/view"
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"

/** The separator is pinned to the one the file already uses, so that opening a
    Windows file does not rewrite it. That pinning has a consequence at the other
    end: CodeMirror then splits only on that string, so line breaks in pasted text
    are not line breaks at all.
 *
 *  Measured in the running app, pasting "one\nthree" into a CRLF document: the
 *  editor showed one line reading "one␤two␤three" with two special-character
 *  placeholders where the reader expected three lines, and the file on disk went
 *  from 3 CRLF and no lone LF to 3 CRLF and 2 lone LF - a consistent file made
 *  inconsistent by a paste nobody asked to convert.
 *
 *  Text the reader inserts is theirs to be written the file's way. This changes
 *  no byte that was on disk; the fidelity the tests next door protect is about
 *  what opening and saving do to existing content. */
describe("pasting into a document that does not use newlines", () => {
  afterEach(cleanup)

  const dropInto = (editor: EditorView, text: string) => {
    const event = new Event("drop", { bubbles: true, cancelable: true })
    Object.defineProperty(event, "dataTransfer", {
      value: { getData: (type: string) => (type === "text/plain" ? text : "") },
    })
    Object.defineProperty(event, "clientX", { value: 0 })
    Object.defineProperty(event, "clientY", { value: 0 })
    editor.contentDOM.dispatchEvent(event)
  }

  const pasteInto = (editor: EditorView, text: string) => {
    const event = new Event("paste", { bubbles: true, cancelable: true }) as Event & {
      clipboardData: { getData: (type: string) => string }
    }
    Object.defineProperty(event, "clipboardData", {
      value: { getData: (type: string) => (type === "text/plain" ? text : "") },
    })
    editor.contentDOM.dispatchEvent(event)
  }

  const editorFor = (content: string, onChange: (next: string) => void, readOnly = false) => {
    const view = render(
      <SourceMarkdownEditor documentSession={1} content={content} onChange={onChange} readOnly={readOnly} />,
    )
    const element = view.container.querySelector<HTMLElement>(".cm-editor")
    const editor = element && EditorView.findFromDOM(element)
    if (!editor) throw new Error("no editor")
    return editor
  }

  it("writes pasted line breaks the way the rest of the file writes them", () => {
    const onChange = vi.fn()
    const editor = editorFor("# Windows note\r\n\r\nalpha\r\n", onChange)
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })

    pasteInto(editor, "one\ntwo\nthree")

    expect(onChange).toHaveBeenLastCalledWith("# Windows note\r\n\r\nalpha\r\none\r\ntwo\r\nthree")
  })

  it("gives the reader the lines they pasted, not one line of placeholders", () => {
    const onChange = vi.fn()
    const editor = editorFor("alpha\r\n", onChange)
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })

    pasteInto(editor, "one\ntwo\nthree")

    expect(editor.state.doc.lines).toBe(4)
  })

  /** A file that uses carriage returns alone is the same case. */
  it("follows a lone carriage return too", () => {
    const onChange = vi.fn()
    const editor = editorFor("alpha\r", onChange)
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })

    pasteInto(editor, "one\ntwo")

    expect(onChange).toHaveBeenLastCalledWith("alpha\rone\rtwo")
  })

  /** Pasting CRLF into a newline document is the same problem the other way. */
  it("follows newlines when that is what the file uses", () => {
    const onChange = vi.fn()
    const editor = editorFor("alpha\n", onChange)
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })

    pasteInto(editor, "one\r\ntwo")

    expect(onChange).toHaveBeenLastCalledWith("alpha\none\ntwo")
  })

  /** Text with no line breaks in it has nothing to convert, and a paste is still
      a paste. */
  it("leaves a paste with no line breaks alone", () => {
    const onChange = vi.fn()
    const editor = editorFor("alpha\r\n", onChange)
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })

    pasteInto(editor, "just words")

    expect(onChange).toHaveBeenLastCalledWith("alpha\r\njust words")
  })

  /** The pane is made read-only while an unsaved-changes prompt is being
      resolved, so that nothing can be typed into a document whose fate is being
      decided. A dom event handler runs whether or not the editor is editable, so
      taking the paste over had to take that with it. */
  it("changes nothing while the pane is read-only", () => {
    const onChange = vi.fn()
    const editor = editorFor("alpha\r\n", onChange, true)

    pasteInto(editor, "one\ntwo")

    expect(onChange).not.toHaveBeenCalled()
    expect(editor.state.doc.toString()).toBe("alpha\n")
  })

  /** Text dropped in arrives by a different event and needed the same conversion.
      The position is not asserted here - jsdom lays nothing out, so every
      coordinate resolves to the same place - and it is checked in the running app
      instead. What is asserted is the thing that was wrong: the line breaks. */
  it("writes dropped line breaks the way the rest of the file writes them", () => {
    const onChange = vi.fn()
    const editor = editorFor("alpha\r\n", onChange)

    dropInto(editor, "one\ntwo\nthree")

    expect(onChange).toHaveBeenCalled()
    const written = onChange.mock.lastCall?.[0] as string
    expect(written).toContain("one\r\ntwo\r\nthree")
    expect(written).not.toContain("one\ntwo")
  })

  it("gives the reader the lines they dropped", () => {
    const onChange = vi.fn()
    const editor = editorFor("alpha\r\n", onChange)

    dropInto(editor, "one\ntwo\nthree")

    expect(editor.state.doc.lines).toBe(4)
  })

  it("leaves a drop with no line breaks to CodeMirror", () => {
    const onChange = vi.fn()
    const editor = editorFor("alpha\r\n", onChange)

    dropInto(editor, "just words")

    expect(onChange).not.toHaveBeenCalled()
  })

  /** Same reason as the paste: a dom event handler runs whether or not the editor
      is editable, and this pane is read-only while an unsaved prompt is resolved. */
  it("changes nothing on a drop while the pane is read-only", () => {
    const onChange = vi.fn()
    const editor = editorFor("alpha\r\n", onChange, true)

    dropInto(editor, "one\ntwo")

    expect(onChange).not.toHaveBeenCalled()
    expect(editor.state.doc.toString()).toBe("alpha\n")
  })
})
