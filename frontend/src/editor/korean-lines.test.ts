// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, expect, it } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"

let view: EditorView
afterEach(() => { view.destroy(); document.body.replaceChildren() })
const open = (doc: string) => {
  view = new EditorView({ parent: document.body, state: EditorState.create({ doc, selection: { anchor: doc.length }, extensions: markdownWriting() }) })
}
const kept = () => [...view.contentDOM.querySelectorAll(".cm-md-korean")].map((element) => element.textContent)

it("keeps the words of a line of Korean whole, and leaves Japanese and English to break as they do", () => {
  open("한국어 문장\n\nEnglish\n\n日本語の文章\n\n" + "회의".normalize("NFD") + "\n\n")
  expect(kept()).toEqual(["한국어 문장", "회의".normalize("NFD")])
})

it("does so in a line as Korean is typed into it", () => {
  open("a\n")
  view.dispatch({ changes: { from: 2, insert: "ㅎ" }, selection: { anchor: 3 } })
  expect(kept()).toEqual(["ㅎ"])
})

it("does so in a table's cells and a block of HTML", () => {
  open("| 항목 | B |\n| --- | --- |\n| c | 값 |\n\n<div><b>가운데</b> 글</div>\n\n")
  expect(kept()).toEqual(["항목", "값", "가운데 글"])
})
