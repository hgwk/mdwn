// @vitest-environment jsdom
import { forceParsing } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"

let view: EditorView | null = null
afterEach(() => { view?.destroy(); view = null })

/** The document with the caret at the end, on a line of its own. */
function show(doc: string) {
  const text = `${doc}\n\nend`
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc: text, selection: { anchor: text.length }, extensions: markdownWriting() }),
  })
  forceParsing(view, text.length, 5000)
  return view
}
const lines = (editor = view!) => [...editor.contentDOM.querySelectorAll(".cm-line")].map((line) => line.textContent).slice(0, -2)
const traces = (editor = view!) => [...editor.contentDOM.querySelectorAll<HTMLElement>(".cm-md-comment")].map((mark) => mark.title)

describe("an HTML comment", () => {
  it("steps aside for a mark that says what it holds", () => {
    const doc = "before <!-- a note --> after\n\n<!-- alone -->"
    show(doc)

    expect(lines()).toEqual(["before … after", "", "…"])
    expect(traces()).toEqual(["a note", "alone"])
    expect(view!.state.doc.toString()).toBe(`${doc}\n\nend`)
  })

  it("keeps the text that shares its line", () => {
    show("<!-- a --> words <!-- b --> more")
    expect(lines()).toEqual(["… words … more"])
  })

  it("shows on the caret's line", () => {
    const editor = show("before <!-- a note --> after")
    editor.dispatch({ selection: { anchor: 0 }, userEvent: "select" })
    expect(lines()).toEqual(["before <!-- a note --> after"])
  })

  it.each([
    ["on lines of its own", "<!--\none\n\ntwo\n-->\n\nafter", ["…", "", "after"]],
    ["inside a sentence", "a <!-- one\ntwo --> b", ["a … b"]],
    ["in a quote", "> <!-- one\n> two -->\n> b", ["…", "b"]],
    ["holding a fence", "<!--\n```js\nx\n```\n-->\n\nafter", ["…", "", "after"]],
  ])("steps aside over several lines %s", (_, doc, drawn) => {
    show(doc)
    expect(lines()).toEqual(drawn)
  })

  it("shows whole wherever the caret is in it", () => {
    const doc = "<!--\none\n\ntwo\n-->"
    const editor = show(doc)
    for (const anchor of [0, 6, 9, 11, doc.length]) {
      editor.dispatch({ selection: { anchor }, userEvent: "select" })
      expect(lines()).toEqual(doc.split("\n"))
    }
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(lines()).toEqual(["…"])
  })

  it.each([
    ["in a fence", "```html\n<!-- a -->\n<!--\nb\n-->\n```"],
    ["in inline code", "`<!-- a -->` and `<!--` then\nmore `-->`"],
    ["never closed", "<!-- a\n\nwords"],
    ["cut by a blank line, which ends the sentence it is in", "a <!-- one\n\ntwo --> b"],
    ["with its first mark escaped", "\\<!-- a\nb -->"],
    ["in the front matter", "---\ntitle: <!--\nother: -->\n---"],
  ])("stays as written %s", (_, doc) => {
    show(doc)
    expect(traces()).toEqual([])
  })

  it("is found as it is closed, and lost as it is opened again", () => {
    const editor = show("<!-- one\ntwo --")
    const at = "<!-- one\ntwo --".length
    editor.dispatch({ changes: { from: at, insert: ">" } })
    expect(traces()).toEqual(["one\ntwo"])
    editor.dispatch({ changes: { from: at, to: at + 1 } })
    expect(traces()).toEqual([])
  })

  it("moves with the text above it", () => {
    const editor = show("words\n\n<!--\none\n-->")
    editor.dispatch({ changes: { from: 0, insert: "more " } })
    expect(lines()).toEqual(["more words", "", "…"])
  })

  it("leaves its mark in a table's cell", () => {
    show("| a |\n| - |\n| b <!-- why --> |")
    expect(view!.contentDOM.querySelector("td")!.textContent).toBe("b …")
    expect(traces()).toEqual(["why"])
  })
})
