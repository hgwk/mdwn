// @vitest-environment jsdom
import { forceParsing } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, expect, it } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"

let view: EditorView
afterEach(() => view.destroy())

/**
 * CodeMirror takes the first short line whose text stands in it by itself for
 * what a line of the document is as high as, and guesses at all that is not on
 * screen by it. One of code, which is lower, had the length of the whole
 * document change each time it came into view, and the page with it.
 */
it("leaves no line of another height for the rest to be measured by", () => {
  const doc = "---\ntitle: A\n\ndate: B\n---\n\nShort.\n\n```\nnpm install\n\n  npx vite\n```\n\n```\n+--+\n│ab│\n```\n\n<div align=\"center\">\n\nWords.\n\n</div>\n\nend"
  view = new EditorView({ parent: document.body, state: EditorState.create({ doc, selection: { anchor: doc.length }, extensions: markdownWriting() }) })
  forceParsing(view, doc.length, 5000)
  const lines = [...view.contentDOM.querySelectorAll(".cm-line")]
  const plain = lines.filter((line) => [...line.childNodes].some((node) => node.nodeType === Node.TEXT_NODE)).map((line) => line.textContent)

  expect(plain).toEqual(["Short.", "Words.", "end"])
  expect(lines.some((line) => line.textContent === "npm install")).toBe(true)
  expect(lines.some((line) => line.matches(".cm-md-html-tags"))).toBe(true)
})
