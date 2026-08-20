// @vitest-environment jsdom
import { EditorView } from "@codemirror/view"
import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { forgetEditorPositions } from "@/lib/editor-position"

const text = Array.from({ length: 60 }, (_, index) => `Line ${index + 1} of the document.`).join("\n")

function show(documentPath: string, content = text) {
  const result = render(
    <SourceMarkdownEditor documentPath={documentPath} content={content} onChange={() => {}} />,
  )
  const view = EditorView.findFromDOM(result.container.querySelector<HTMLElement>(".cm-editor")!)!
  return { ...result, view }
}

/** A tab that stays open keeps its text, and now keeps the reader's place in it.
    The editor is still built fresh per document - one file's undo history and
    line separator must not reach another - so the caret is carried across the
    remount rather than the view being kept alive. */
describe("returning to a document that was left open", () => {
  beforeEach(forgetEditorPositions)
  afterEach(cleanup)

  it("puts the caret back where it was left", () => {
    const first = show("/w/long.md")
    first.view.dispatch({ selection: { anchor: 120, head: 160 } })
    first.unmount()

    const again = show("/w/long.md")

    expect(again.view.state.selection.main.anchor).toBe(120)
    expect(again.view.state.selection.main.head).toBe(160)
  })

  it("opens a document it has not seen at the top", () => {
    const first = show("/w/long.md")
    first.view.dispatch({ selection: { anchor: 120, head: 160 } })
    first.unmount()

    const other = show("/w/other.md")

    expect(other.view.state.selection.main.head).toBe(0)
  })

  /** The file on disk is the only copy. A caret remembered at offset 120 in a
      document another program has since truncated is out of range, and
      CodeMirror answers an out-of-range selection by throwing. */
  it("survives the document being shortened while the tab sat in the background", () => {
    const first = show("/w/long.md")
    first.view.dispatch({ selection: { anchor: 120, head: 160 } })
    first.unmount()

    const again = show("/w/long.md", "tiny")

    expect(again.view.state.doc.toString()).toBe("tiny")
    expect(again.view.state.selection.main.head).toBe(4)
  })
})
