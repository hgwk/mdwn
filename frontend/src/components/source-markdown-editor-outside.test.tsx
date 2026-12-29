// @vitest-environment jsdom
import { undo } from "@codemirror/commands"
import { foldEffect, foldedRanges } from "@codemirror/language"
import { EditorView } from "@codemirror/view"
import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { outsideChanges } from "@/editor/outside-changes"
import { loadOutsideMarking } from "@/editor/outside-text"
import { forgetHistories } from "@/lib/editor-history"
import { forgetEditorPositions } from "@/lib/editor-position"

const paragraphs = Array.from({ length: 40 }, (_, index) => `Paragraph ${index + 1}.`)
const text = paragraphs.join("\n\n")
const changed = text.replace("Paragraph 3.", "Paragraph three.").replace("Paragraph 20.", "New.\n\nParagraph 20.")

function show(content: string, session = 1) {
  const onChange = vi.fn()
  const element = (next: string) => <SourceMarkdownEditor documentSession={session} content={next} onChange={onChange} />
  const result = render(element(content))
  const view = EditorView.findFromDOM(result.container.querySelector<HTMLElement>(".cm-editor")!)!
  return { view, onChange, disk: (next: string) => result.rerender(element(next)), unmount: result.unmount }
}

const kinds = (view: EditorView) => outsideChanges(view.state).map((mark) => mark.kind)

describe("a document changed on disk while it is open", () => {
  beforeAll(loadOutsideMarking)
  beforeEach(() => { forgetHistories(); forgetEditorPositions() })
  afterEach(cleanup)

  it("marks what changed, and shows the text on disk exactly", () => {
    const { view, disk, onChange } = show(text)
    disk(changed)
    expect(view.state.doc.toString()).toBe(changed)
    expect(kinds(view)).toEqual(["modified", "added"])
    expect(onChange).not.toHaveBeenCalled()
  })

  it("keeps the caret in its own words", () => {
    const { view, disk } = show(text)
    view.dispatch({ selection: { anchor: text.indexOf("graph 30.") } })
    disk(changed)
    expect(view.state.sliceDoc(view.state.selection.main.head).startsWith("graph 30.")).toBe(true)
  })

  it("keeps folded sections folded", () => {
    const { view, disk } = show(text)
    const from = text.indexOf("Paragraph 30.")
    view.dispatch({ effects: foldEffect.of({ from, to: from + 40 }) })
    disk(changed)
    expect(foldedRanges(view.state).size).toBe(1)
  })

  it("cannot be undone into the file, as before", () => {
    const { view, disk } = show(text)
    disk(changed)
    undo(view)
    expect(view.state.doc.toString()).toBe(changed)
  })

  it("marks nothing the reader typed", () => {
    const { view, onChange } = show(text)
    view.dispatch({ changes: { from: 0, insert: "Mine. " } })
    expect(onChange).toHaveBeenCalled()
    expect(kinds(view)).toEqual([])
  })

  it("marks what changed while its tab was in the background", () => {
    show(text).unmount()
    const { view, onChange } = show(changed)
    expect(view.state.doc.toString()).toBe(changed)
    expect(kinds(view)).toEqual(["modified", "added"])
    expect(onChange).not.toHaveBeenCalled()
  })

  it("keeps its marks while its tab is in the background", () => {
    const first = show(text)
    first.disk(changed)
    first.unmount()
    expect(kinds(show(changed).view)).toEqual(["modified", "added"])
  })

  it("marks nothing in a document seen for the first time", () => {
    show(text, 1).unmount()
    expect(kinds(show(changed, 2).view)).toEqual([])
  })

  it("marks nothing when only the line endings changed", () => {
    const { view, disk } = show("a\nb\nc")
    disk("a\r\nb\r\nc")
    expect(view.state.lineBreak).toBe("\r\n")
    expect(kinds(view)).toEqual([])
  })
})
