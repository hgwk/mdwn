// @vitest-environment jsdom
import { copyLineDown, copyLineUp, cursorCharLeft, cursorDocStart, deleteCharBackward, deleteLine, deleteToLineStart, history, moveLineDown, moveLineUp, redo, selectAll, undo, undoDepth } from "@codemirror/commands"
import { forceParsing } from "@codemirror/language"
import { EditorState, Transaction } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"
import { headingsIn } from "@/lib/headings"

const mark = "\ufeff"
let view: EditorView
afterEach(() => view?.destroy())

function open(text: string, at = 0) {
  view = new EditorView({ parent: document.body, state: EditorState.create({ doc: text, selection: { anchor: at }, extensions: [markdownWriting(), history()] }) })
  forceParsing(view, text.length, 5000)
  return view
}
const text = () => view.state.doc.toString()
const caret = () => [view.state.selection.main.anchor, view.state.selection.main.head]
const type = (typed: string) => view.dispatch(view.state.replaceSelection(typed), { userEvent: "input.type" })

describe("the byte order mark a file begins with", () => {
  it("stays in front of what is typed at the top", () => {
    open(`${mark}# Title\nbody`)
    type("x")
    type("y")
    expect(text()).toBe(`${mark}xy# Title\nbody`)
    expect(caret()).toEqual([3, 3])
    undo(view)
    expect(text()).toBe(`${mark}# Title\nbody`)
  })

  it("is not something the caret or a selection can go before", () => {
    open(`${mark}ab`, 2)
    cursorDocStart(view)
    expect(caret()).toEqual([1, 1])
    cursorCharLeft(view)
    expect(caret()).toEqual([1, 1])
    selectAll(view)
    expect(caret()).toEqual([1, 3])
  })

  it.each([["deleted", ""], ["replaced", "new"], ["replaced by text with a mark of its own", `${mark}new`]])("is there after everything is %s, which one undo takes back", (_, put) => {
    open(`${mark}one\ntwo`)
    selectAll(view)
    type(put)
    expect(text()).toBe(`${mark}${put.replace(mark, "")}`)
    undo(view)
    expect(text()).toBe(`${mark}one\ntwo`)
    redo(view)
    expect(text()).toBe(`${mark}${put.replace(mark, "")}`)
  })

  it("is not deleted, and trying leaves nothing to undo", () => {
    open(`${mark}ab`, 1)
    deleteCharBackward(view)
    deleteToLineStart(view)
    view.dispatch({ changes: { from: 0, to: 1 } })
    expect(text()).toBe(`${mark}ab`)
    expect(undoDepth(view.state)).toBe(0)
  })

  it.each([
    ["moved down", moveLineDown, 1, "two\none"], ["taken over by the next", moveLineUp, 6, "two\none"], ["deleted", deleteLine, 1, "two"],
    ["copied down", copyLineDown, 1, "one\none\ntwo"], ["copied up", copyLineUp, 1, "one\none\ntwo"],
  ])("stays, once, when its line is %s", (_, command, at, after) => {
    open(`${mark}one\ntwo`, at)
    command(view)
    expect(text()).toBe(mark + after)
    undo(view)
    expect(text()).toBe(`${mark}one\ntwo`)
  })

  it("comes and goes with the file on disk", () => {
    const outside = Transaction.addToHistory.of(false)
    open(`${mark}ab`)
    view.dispatch({ changes: { from: 0, to: 1 }, annotations: outside })
    expect(text()).toBe("ab")
    view.dispatch({ changes: { from: 0, insert: mark }, annotations: outside })
    expect(text()).toBe(`${mark}ab`)
  })

  it("does not come into a file without one by a paste, and no other text is touched", () => {
    open("")
    type(`${mark}pasted ${mark}`)
    expect(text()).toBe(`pasted ${mark}`)
    type("!")
    expect(text()).toBe(`pasted ${mark}!`)
    selectAll(view)
    expect(caret()).toEqual([0, text().length])
  })

  it("is no part of a line that is copied", () => {
    open(`${mark}one\ntwo`, 1)
    const copied = view.state.facet(EditorView.clipboardOutputFilter).reduce((all, filter) => filter(all, view.state), `${mark}one\n`)
    expect(copied).toBe("one\n")
  })

  it.each([
    ["a heading", "# Title\n\nend", ".cm-md-heading-1", "Title"], ["its fields", "---\na: b\n---\n\nend", ".cm-md-frontmatter", "---"],
    ["code", "```js\none\n```\n\nend", ".cm-md-codeblock", "```js"],
  ])("does not keep %s on the first line from being drawn, and is not seen", (_, doc, selector, shown) => {
    open(mark + doc, doc.length + 1)
    expect(headingsIn(mark + doc)).toHaveLength(doc.startsWith("#") ? 1 : 0)
    expect(view.contentDOM.querySelector(selector)?.textContent).toBe(shown)
    expect(view.contentDOM.querySelector(".cm-specialChar")).toBeNull()
  })
})
