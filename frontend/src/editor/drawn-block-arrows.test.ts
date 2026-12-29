// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { forceParsing } from "@codemirror/language"
import { EditorSelection, EditorState } from "@codemirror/state"
import { EditorView, runScopeHandlers } from "@codemirror/view"
import { afterEach, expect, it, vi } from "vitest"

import { drawnBlockArrows } from "@/editor/drawn-block-arrows"
import { liveTables } from "@/editor/live-preview-tables"
import { markdownSyntax } from "@/editor/markdown-syntax"

const table = "| A | B |\n| --- | --- |\n| 1 | 2 |"
const doc = `above\n\n${table}\n\nbelow\nlast`
let view: EditorView
afterEach(() => view.destroy())

/** Where CodeMirror's own arrow would land stands in for a layout jsdom has not. */
function show(caret: number, lands: number) {
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc, selection: { anchor: caret }, extensions: [markdown({ extensions: markdownSyntax }), liveTables(), drawnBlockArrows] }),
  })
  forceParsing(view, doc.length, 5000)
  vi.spyOn(view, "moveVertically").mockReturnValue(EditorSelection.cursor(lands))
}
const press = (key: "ArrowUp" | "ArrowDown") =>
  runScopeHandlers(view, new KeyboardEvent("keydown", { key, keyCode: key === "ArrowUp" ? 38 : 40 }), "editor")
const start = doc.indexOf(table)
const end = start + table.length

it("goes into a drawn block from above, on its first line", () => {
  show(start - 1, end + 1)
  expect(view.contentDOM.querySelector("table")).not.toBeNull()
  press("ArrowDown")
  expect(view.state.selection.main.head).toBe(start)
  expect(view.contentDOM.querySelector("table")).toBeNull()
})

it("goes into it from below, on its last line", () => {
  show(end + 1, start - 1)
  press("ArrowUp")
  expect(view.state.selection.main.head).toBe(doc.indexOf("| 1 | 2 |"))
})

it("leaves every other move to the editor", () => {
  show(doc.indexOf("below"), doc.indexOf("last"))
  press("ArrowDown")
  expect(view.state.selection.main.head).not.toBe(start)
  view.destroy()
  // Still within its own wrapped line.
  show(start - 1, start - 1)
  press("ArrowDown")
  expect(view.state.selection.main.head).not.toBe(start)
})
