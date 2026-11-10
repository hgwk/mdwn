// @vitest-environment jsdom
import { EditorView } from "@codemirror/view"
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"

function show(content: string, readOnly = false) {
  const onChange = vi.fn()
  const view = render(
    <SourceMarkdownEditor documentSession={1} content={content} onChange={onChange} readOnly={readOnly} />,
  )
  const editor = EditorView.findFromDOM(view.container.querySelector<HTMLElement>(".cm-editor")!)!
  return { editor, onChange }
}

function paste(editor: EditorView, text: string) {
  const event = new Event("paste", { bubbles: true, cancelable: true })
  Object.defineProperty(event, "clipboardData", {
    value: { getData: (type: string) => (type === "text/plain" ? text : "") },
  })
  editor.contentDOM.dispatchEvent(event)
}

/** Selecting words and pasting an address over them makes a link of them, as it
    does in Obsidian, rather than throwing the words away for the address. */
describe("pasting an address over a selection", () => {
  afterEach(cleanup)

  it("makes the selection a link to the address", () => {
    const { editor, onChange } = show("read the guide today")
    editor.dispatch({ selection: { anchor: 5, head: 14 } })

    paste(editor, "https://example.com/guide\n")

    expect(onChange).toHaveBeenLastCalledWith("read [the guide](https://example.com/guide) today")
  })

  it("pastes the address as it is when nothing is selected", () => {
    const { editor, onChange } = show("see ")
    editor.dispatch({ selection: { anchor: 4 } })

    paste(editor, "https://example.com")

    expect(onChange).not.toHaveBeenCalledWith(expect.stringContaining("]("))
  })

  it("replaces a selected address rather than linking it to another", () => {
    const { editor, onChange } = show("https://old.example")
    editor.dispatch({ selection: { anchor: 0, head: 19 } })

    paste(editor, "https://new.example")

    expect(onChange).not.toHaveBeenCalledWith(expect.stringContaining("]("))
  })

  it("leaves ordinary text pasted over a selection alone", () => {
    const { editor, onChange } = show("read the guide")
    editor.dispatch({ selection: { anchor: 5, head: 14 } })

    paste(editor, "two words")

    expect(onChange).not.toHaveBeenCalledWith(expect.stringContaining("]("))
  })

  it("leaves an address pasted inside inline code as plain text", () => {
    const { editor, onChange } = show("run `the guide` now")
    editor.dispatch({ selection: { anchor: 5, head: 14 } })

    paste(editor, "https://example.com")

    expect(onChange).not.toHaveBeenCalledWith(expect.stringContaining("]("))
  })

  /** The pane is held read-only while an unsaved-changes prompt settles.
      CodeMirror's own version of this wrote into it anyway. */
  it("does nothing in a read-only document", () => {
    const { editor, onChange } = show("read the guide", true)
    editor.dispatch({ selection: { anchor: 5, head: 14 } })

    paste(editor, "https://example.com")

    expect(onChange).not.toHaveBeenCalled()
  })
})
