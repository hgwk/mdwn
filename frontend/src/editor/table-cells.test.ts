// @vitest-environment jsdom
import { ensureSyntaxTree } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"
import { nextTableCell, previousTableCell } from "@/editor/table-cells"

const doc = "| a | b |\n| --- | --- |\n| 1 | 2 |\n\nafter\n"

function editor(at: number) {
  const view = new EditorView({ parent: document.body, state: EditorState.create({ doc, selection: { anchor: at }, extensions: markdownWriting() }) })
  ensureSyntaxTree(view.state, doc.length)
  return view
}

const caret = (view: EditorView) => view.state.selection.main.head

describe("Tab in a table", () => {
  afterEach(() => { document.body.innerHTML = "" })

  it("goes cell to cell, over the delimiter row, and back", () => {
    const view = editor(doc.indexOf("a"))

    nextTableCell(view)
    expect(caret(view)).toBe(doc.indexOf("b"))
    nextTableCell(view)
    expect(caret(view)).toBe(doc.indexOf("1"))
    previousTableCell(view)
    expect(caret(view)).toBe(doc.indexOf("b"))
  })

  it("adds a row as wide as the table past its last cell", () => {
    const view = editor(doc.indexOf("2"))

    expect(nextTableCell(view)).toBe(true)
    expect(view.state.doc.toString()).toBe("| a | b |\n| --- | --- |\n| 1 | 2 |\n|  |  |\n\nafter\n")
    expect(caret(view)).toBe(view.state.doc.toString().indexOf("|  |  |") + 2)
  })

  it("leaves Tab alone outside a table", () => {
    expect(nextTableCell(editor(doc.indexOf("after")))).toBe(false)
  })

  it("keeps a table inside a quote inside it", () => {
    const quoted = "> | a | b |\n> | --- | --- |\n> | 1 | 2 |\n"
    const view = new EditorView({ parent: document.body, state: EditorState.create({ doc: quoted, selection: { anchor: quoted.indexOf("a") }, extensions: markdownWriting() }) })
    ensureSyntaxTree(view.state, quoted.length)

    nextTableCell(view)
    expect(caret(view)).toBe(quoted.indexOf("b"))
    view.dispatch({ selection: { anchor: quoted.indexOf("2") } })
    nextTableCell(view)
    expect(view.state.doc.toString()).toBe("> | a | b |\n> | --- | --- |\n> | 1 | 2 |\n> |  |  |\n")
  })
})
