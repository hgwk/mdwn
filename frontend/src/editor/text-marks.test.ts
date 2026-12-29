// @vitest-environment jsdom
import { ensureSyntaxTree } from "@codemirror/language"
import { EditorSelection, EditorState, type StateCommand } from "@codemirror/state"
import { describe, expect, it } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"
import { toggleHighlight, toggleInlineCode, toggleStrikethrough } from "@/editor/text-marks"

function run(command: StateCommand, marked: string): string {
  const from = marked.search(/[‹|]/)
  const to = marked[from] === "|" ? from : marked.indexOf("›") - 1
  let state = EditorState.create({ doc: marked.replace(/[‹›|]/g, ""), selection: EditorSelection.range(from, to), extensions: markdownWriting() })
  ensureSyntaxTree(state, state.doc.length)
  command({ state, dispatch: (tr) => { state = tr.state } })
  const { main } = state.selection
  const text = state.doc.toString()
  if (main.empty) return `${text.slice(0, main.from)}|${text.slice(main.from)}`
  return `${text.slice(0, main.from)}‹${text.slice(main.from, main.to)}›${text.slice(main.to)}`
}

describe.each([
  ["strikethrough", toggleStrikethrough, "~~"],
  ["highlight", toggleHighlight, "=="],
  ["inline code", toggleInlineCode, "`"],
])("%s", (_name, command, mark) => {
  it("goes on and off around a selection, or the word at the caret", () => {
    expect(run(command, "say ‹this› now")).toBe(`say ${mark}‹this›${mark} now`)
    expect(run(command, `say ${mark}‹this›${mark} now`)).toBe("say ‹this› now")
    expect(run(command, `say ‹${mark}this${mark}› now`)).toBe("say ‹this› now")
    expect(run(command, "say th|is now")).toBe(`say ${mark}th|is${mark} now`)
    expect(run(command, `say ${mark}th|is one${mark} now`)).toBe("say th|is one now")
  })

  it("puts in an empty pair away from a word, and marks each line on its own", () => {
    expect(run(command, "say | now")).toBe(`say ${mark}|${mark} now`)
    expect(run(command, "‹- one\n- two›")).toBe(`- ‹${mark}one${mark}\n- ${mark}two${mark}›`)
  })
})

it("fences code that holds a backtick with a longer run", () => {
  expect(run(toggleInlineCode, "‹a`b›")).toBe("``‹a`b›``")
})
