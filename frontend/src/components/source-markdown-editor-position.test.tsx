// @vitest-environment jsdom
import { foldEffect } from "@codemirror/language"
import { EditorView } from "@codemirror/view"
import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { editorPositionOf, forgetEditorPositions, rememberEditorPosition } from "@/lib/editor-position"

const text = Array.from({ length: 60 }, (_, index) => `Line ${index + 1} of the document.`).join("\n")

function show(documentSession: number | undefined, content = text) {
  const result = render(
    <SourceMarkdownEditor documentSession={documentSession} content={content} onChange={() => {}} />,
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
    const first = show(1)
    first.view.dispatch({ selection: { anchor: 120, head: 160 } })
    first.unmount()

    const again = show(1)

    expect(again.view.state.selection.main.anchor).toBe(120)
    expect(again.view.state.selection.main.head).toBe(160)
  })

  /** Reopening is not returning to a tab that stayed open. The path may hold a
      different file by then - measured in the app, a three line note created at
      the path of a 200 paragraph one - and the number is given out once, so the
      new tab has nothing to restore. */
  it("opens a reopened document at the top, since it is a new tab", () => {
    const first = show(1)
    first.view.dispatch({ selection: { anchor: 120, head: 160 } })
    first.unmount()

    const reopened = show(3)

    expect(reopened.view.state.selection.main.head).toBe(0)
  })

  it("remembers nothing for a document with no session number", () => {
    const first = show(undefined)
    first.view.dispatch({ selection: { anchor: 120, head: 160 } })
    first.unmount()

    const again = show(undefined)

    expect(again.view.state.selection.main.head).toBe(0)
  })

  it("takes the place again when what is folded changes, which scrolls nothing", () => {
    const { view } = show(1)
    const taken = vi.spyOn(view, "scrollSnapshot")

    view.dispatch({ effects: foldEffect.of({ from: 30, to: 90 }) })

    expect(taken).toHaveBeenCalled()
  })

  it("opens a document it has not seen at the top", () => {
    const first = show(1)
    first.view.dispatch({ selection: { anchor: 120, head: 160 } })
    first.unmount()

    const other = show(2)

    expect(other.view.state.selection.main.head).toBe(0)
  })

  /** The file on disk is the only copy. A caret remembered at offset 120 in a
      document another program has since truncated is out of range, and
      CodeMirror answers an out-of-range selection by throwing. */
  it("survives the document being shortened while the tab sat in the background", () => {
    const first = show(1)
    first.view.dispatch({ selection: { anchor: 120, head: 160 } })
    first.unmount()

    const again = show(1, "tiny")

    expect(again.view.state.doc.toString()).toBe("tiny")
    expect(again.view.state.selection.main.head).toBe(4)
  })

  /** The app can end without this editor ever being taken down - quit, or
      killed - so the place is recorded while it is open, not only on leaving. */
  it("records the place shortly after the caret moves, with the document still open", () => {
    vi.useFakeTimers()
    try {
      const { view } = show(1)
      view.dispatch({ selection: { anchor: 120, head: 160 } })
      vi.advanceTimersByTime(1000)
      expect(editorPositionOf(1)).toMatchObject({ anchor: 120, head: 160 })
    } finally {
      vi.useRealTimers()
    }
  })

  /** Aligning the first line with the top of the pane scrolls the space above
      it away, 89 pixels in the app, on a document that was never scrolled. */
  it("does not scroll a document that was left at its top", () => {
    const scroll = vi.spyOn(EditorView, "scrollIntoView")
    try {
      rememberEditorPosition(1, { anchor: 4, head: 4, topOffset: 0, scroll: null, documentLength: 0 })
      expect(show(1).view.state.selection.main.head).toBe(4)
      expect(scroll).not.toHaveBeenCalled()
    } finally {
      scroll.mockRestore()
    }
  })
})
