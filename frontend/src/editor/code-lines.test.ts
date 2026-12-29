// @vitest-environment jsdom
import { forceParsing } from "@codemirror/language"
import { markdown } from "@codemirror/lang-markdown"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, expect, it } from "vitest"

import { livePreview } from "@/editor/live-preview"

let view: EditorView | null = null
afterEach(() => {
  view?.destroy()
  view = null
})

function show(code: string) {
  const doc = `\`\`\`\n${code}\n\`\`\`\n\nend`
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc, selection: { anchor: doc.length }, extensions: [markdown(), livePreview()] }),
  })
  forceParsing(view, doc.length, 5000)
  return view.contentDOM
}
const wide = (page: HTMLElement) => [...page.querySelectorAll(".cm-md-wide")].map((char) => char.textContent).join("")

it("gives Hangul and emoji two columns in a drawing, and joins its lines", () => {
  const page = show("┌──────┐\n│ 한글 │ ✅ ▶\n└──────┘")

  expect(wide(page)).toBe("한글✅")
  expect(page.querySelectorAll(".cm-md-drawing")).toHaveLength(5)
})

it("gives them two columns in text set out in columns", () => {
  const page = show("이름    상태\nname    done")

  expect(wide(page)).toBe("이름상태")
  expect(page.querySelector(".cm-md-drawing")).toBeNull()
})

it("leaves Hangul in other code as it is set", () => {
  expect(wide(show("  // 이름을 바꾼다\nrename()"))).toBe("")
})

it("wraps a long line of code under its own indent", () => {
  const page = show("if x\n    run\n\t\ttabbed\n  a\tb")
  const indents = [...page.querySelectorAll<HTMLElement>(".cm-md-codeblock")].map((line) => line.style.getPropertyValue("--code-indent"))

  expect(indents).toEqual(["", "", "4", "8", "", ""])
})
