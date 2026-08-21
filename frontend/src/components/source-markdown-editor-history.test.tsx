// @vitest-environment jsdom
import { undo } from "@codemirror/commands"
import { EditorView } from "@codemirror/view"
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"

function show(content: string) {
  const result = render(
    <SourceMarkdownEditor documentSession={1} content={content} onChange={() => {}} />,
  )
  const view = EditorView.findFromDOM(result.container.querySelector<HTMLElement>(".cm-editor")!)!
  return { ...result, view }
}

describe("undo after the text has been replaced from disk", () => {
  afterEach(cleanup)

  /** Replacing the text is how the app answers "use the version on disk" - the
      reader's own choice, made in a banner with two buttons. Leaving that
      replacement in the undo history made one reflexive keystroke put the
      abandoned text back, and autosave then wrote it over the file the reader
      had just chosen to keep. Measured in the app: a file rewritten outside to
      "REPLACED FROM OUTSIDE" was gone after a single undo. */
  it("leaves nothing to undo once the text came from disk", () => {
    const first = show("mine\n")
    first.view.dispatch({ changes: { from: first.view.state.doc.length, insert: "edited" } })

    first.rerender(
      <SourceMarkdownEditor documentSession={1} content={"from disk\n"} onChange={() => {}} />,
    )
    undo(first.view)

    expect(first.view.state.doc.toString()).toBe("from disk\n")
  })

  /** Undo has to keep working for ordinary editing; the history is only dropped
      where the text stopped being the reader's. */
  it("still undoes the reader's own edit", () => {
    const { view } = show("mine\n")
    view.dispatch({ changes: { from: view.state.doc.length, insert: "edited" } })

    undo(view)

    expect(view.state.doc.toString()).toBe("mine\n")
  })

  it("clears history when disk changed only the line-ending format", () => {
    const first = show("mine\n")
    first.view.dispatch({ changes: { from: first.view.state.doc.length, insert: "edited" } })

    first.rerender(
      <SourceMarkdownEditor documentSession={1} content={"mine\r\nedited"} onChange={() => {}} />,
    )
    undo(first.view)

    expect(first.view.state.doc.sliceString(0, first.view.state.doc.length, first.view.state.lineBreak)).toBe("mine\r\nedited")
  })
})
