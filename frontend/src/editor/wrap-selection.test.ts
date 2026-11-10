// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { wrapSelection } from "@/editor/wrap-selection"

let view: EditorView | null = null

afterEach(() => {
  view?.destroy()
  view = null
})

function show(doc: string, from: number, to: number, readOnly = false) {
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      selection: { anchor: from, head: to },
      extensions: [wrapSelection, EditorState.readOnly.of(readOnly)],
    }),
  })
  return view
}

/** What typing the text does, through the same path the browser's input takes. */
function type(editor: EditorView, text: string) {
  const { from, to } = editor.state.selection.main
  const handled = editor.state.facet(EditorView.inputHandler).some((handler) => handler(editor, from, to, text, () => editor.state.update({ changes: { from, to, insert: text } })))
  if (!handled) editor.dispatch({ changes: { from, to, insert: text } })
}

const selected = (editor: EditorView) => {
  const { from, to } = editor.state.selection.main
  return editor.state.sliceDoc(from, to)
}

describe("typing a mark over a selection", () => {
  it.each([
    ["(", "say (this) now"],
    ["[", "say [this] now"],
    ["`", "say `this` now"],
    ["*", "say *this* now"],
    ["~", "say ~this~ now"],
  ])("wraps the selection in %s and keeps it selected", (mark, written) => {
    const editor = show("say this now", 4, 8)

    type(editor, mark)

    expect(editor.state.doc.toString()).toBe(written)
    expect(selected(editor)).toBe("this")
  })

  /** Pressing * twice is how bold is written, and it should be. */
  it("lets the same mark be typed again to make bold", () => {
    const editor = show("say this now", 4, 8)

    type(editor, "*")
    type(editor, "*")

    expect(editor.state.doc.toString()).toBe("say **this** now")
  })

  it("types the mark as usual with nothing selected", () => {
    const editor = show("say ", 4, 4)

    type(editor, "(")

    expect(editor.state.doc.toString()).toBe("say (")
  })

  it("replaces the selection with an ordinary letter", () => {
    const editor = show("say this now", 4, 8)

    type(editor, "a")

    expect(editor.state.doc.toString()).toBe("say a now")
  })

  it("keeps the close on the selected line when the selection takes its break", () => {
    const editor = show("one\ntwo", 0, 4)

    type(editor, "(")

    expect(editor.state.doc.toString()).toBe("(one)\ntwo")
  })
})
