// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"
import { placeCaret } from "@/editor/placed-caret"

let view: EditorView

const open = (doc: string) => {
  view = new EditorView({ parent: document.body, state: EditorState.create({ doc, extensions: markdownWriting() }) })
}
const press = (anchor: number) => view.dispatch({ selection: { anchor }, userEvent: "select.pointer" })
const lines = () => [...view.contentDOM.querySelectorAll(".cm-line")].map((line) => line.textContent)

/** The document as read, but for some of its lines. */
const but = (changed: Record<number, string>) => read.map((line, index) => changed[index] ?? line)

afterEach(() => {
  view.destroy()
  document.body.replaceChildren()
})

const doc = "# Title\n\nsome **bold**\n\n```ts\nlet a\n```\n\nend"
const read: readonly string[] = ["Title", "", "some bold", "", "", "let a", "", "", "end"]

describe("a document", () => {
  it("opens to be read, its first line too", () => {
    open(doc)
    expect(lines()).toEqual(read)
  })

  it("shows the Markdown of the place that is pressed, and of no other", () => {
    open(doc)
    press(12)
    expect(lines()).toEqual(but({ 2: "some **bold**" }))
    press(0)
    expect(lines()).toEqual(but({ 0: "# Title" }))
  })

  it("shows a block's fences from any of its lines, and where they were nothing moves", () => {
    open(doc)
    press(doc.indexOf("let"))
    expect(lines()).toEqual(but({ 4: "```ts", 6: "```" }))
  })

  it("stays to be read where a jump lands", () => {
    open(doc)
    press(0)
    view.dispatch({ selection: { anchor: 12 } })
    expect(lines()).toEqual(read)
  })

  it("shows what is typed into", () => {
    open(doc)
    view.dispatch({ changes: { from: 0, insert: "#" }, selection: { anchor: 1 }, userEvent: "input.type" })
    expect(lines()[0]).toBe("## Title")
  })

  it("does not draw a line again under a syllable being composed", () => {
    open("**a** b")
    view.dispatch({ changes: { from: 0, insert: "ㅎ" }, selection: { anchor: 1 }, userEvent: "input.type.compose" })
    expect(lines()).toEqual(["ㅎa b"])
  })

  it("stays to be read when something is written away from the caret", () => {
    open(`${doc}\n\n- [ ] task`)
    const box = view.state.doc.length - 7
    view.dispatch({ changes: { from: box, to: box + 1, insert: "x" }, userEvent: "input.toggle" })
    expect(lines()[0]).toBe("Title")
  })

  it("is one to read again once the reader has left it", () => {
    open(doc)
    press(0)
    view.dispatch({ effects: placeCaret.of(false) })
    expect(lines()).toEqual(read)
  })

  it("keeps the marks around its fields for when they are pressed", () => {
    open("---\na: b\n---\n\nend")
    expect(lines()).toEqual(["", "a: b", "", "", "end"])
    press(5)
    expect(lines()).toEqual(["---", "a: b", "---", "", "end"])
  })
})

describe("the language of a block", () => {
  const named = () => view.contentDOM.querySelector("[data-language]")?.getAttribute("data-language") ?? null

  it.each([["ts", "ts"], ["js {1,3}", "js"], ["text", null], ["", null]])("```%s names %s", (info, language) => {
    open(`first\n\n\`\`\`${info}\na\n\`\`\``)
    expect(named()).toBe(language)
    press(view.state.doc.length - 5)
    expect(named()).toBeNull()
  })
})
