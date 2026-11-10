// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { ensureSyntaxTree } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { GFM } from "@lezer/markdown"
import { afterEach, describe, expect, it } from "vitest"

import { cellsOf, liveTables } from "@/editor/live-preview-tables"

let view: EditorView | null = null
afterEach(() => {
  view?.destroy()
  view = null
})

const doc = "intro\n\n| Name | Count |\n| :--- | ---: |\n| a \\| b | 2 |\n\nend\n"

function show(caret: number) {
  const state = EditorState.create({ doc, selection: { anchor: caret }, extensions: [markdown({ extensions: [GFM] }), liveTables()] })
  ensureSyntaxTree(state, state.doc.length)
  view = new EditorView({ parent: document.body, state })
  return view
}

describe("a table in the live preview", () => {
  it("is drawn as a table while the caret is elsewhere", () => {
    const editor = show(0)
    const table = editor.contentDOM.querySelector("table.cm-md-table")!

    expect([...table.querySelectorAll("th")].map((cell) => cell.textContent)).toEqual(["Name", "Count"])
    expect([...table.querySelectorAll("td")].map((cell) => cell.textContent)).toEqual(["a | b", "2"])
    expect((table.querySelectorAll("td")[1] as HTMLElement).style.textAlign).toBe("right")
    expect(editor.state.doc.toString()).toBe(doc)
  })

  it("shows its Markdown while the caret is in it", () => {
    const editor = show(doc.indexOf("Count"))

    expect(editor.contentDOM.querySelector("table.cm-md-table")).toBeNull()
    expect(editor.contentDOM.textContent).toContain("| Name | Count |")
  })

  it("puts the caret in the table when the drawn table is pressed", () => {
    const editor = show(0)

    editor.contentDOM.querySelector(".cm-md-table-frame")!
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))

    expect(editor.state.selection.main.head).toBe(doc.indexOf("| Name"))
    expect(editor.contentDOM.querySelector("table.cm-md-table")).toBeNull()
  })
})

describe("a table row's cells", () => {
  it.each([
    ["| a | b |", ["a", "b"]],
    ["a | b", ["a", "b"]],
    ["| a \\| b | c |", ["a | b", "c"]],
    ["| | b |", ["", "b"]],
  ])("reads %s", (line, cells) => {
    expect(cellsOf(line)).toEqual(cells)
  })
})
