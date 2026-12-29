// @vitest-environment jsdom
import { EditorSelection, EditorState } from "@codemirror/state"
import { EditorView, runScopeHandlers } from "@codemirror/view"
import { afterEach, describe, expect, it, vi } from "vitest"

import { formattingCommands } from "@/editor/formatting"
import { markdownWriting } from "@/editor/markdown-writing"
import { tableCommands } from "@/editor/table-edit"

/** Further down than an editor reads before it is first drawn. */
const above = "Words.\n\n".repeat(600)
const codes: Record<string, number> = { Enter: 13, Tab: 9, ArrowUp: 38, ArrowDown: 40 }
let view: EditorView

afterEach(() => {
  vi.restoreAllMocks()
  view.destroy()
})

/** The end of a long document as nothing has read it yet; the caret is "¦". */
function open(marked: string) {
  const text = above + marked
  const caret = text.indexOf("¦")
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc: text.replace("¦", ""), selection: EditorSelection.cursor(caret), extensions: markdownWriting() }),
  })
}
function press(chord: string) {
  const key = chord.replace(/^(?:Alt-|Shift-)+/, "")
  runScopeHandlers(view, new KeyboardEvent("keydown", { key, keyCode: codes[key], altKey: chord.includes("Alt-"), shiftKey: chord.includes("Shift-") }), "editor")
}
const run = (command: string) => [...formattingCommands, ...tableCommands].find((each) => each.command === command)!.run(view)
const written = () => view.state.doc.toString().slice(above.length)
/** A Mac too busy to read anything in the time it is given. */
function tooBusy() {
  let now = 0
  vi.spyOn(Date, "now").mockImplementation(() => now += 5000)
}

const long = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `${from + i}. item`).join("\n")

const cases: [string, () => void, string, string][] = [
  ["Alt-Up", () => press("Alt-ArrowUp"), "1. a\n2. b¦\n   - x\n   - y\n3. c", "1. b\n   - x\n   - y\n2. a\n3. c"],
  ["Alt-Down", () => press("Alt-ArrowDown"), "1. a¦\n   - x\n2. b\n   - y\n3. c", "1. b\n   - y\n2. a\n   - x\n3. c"],
  ["Shift-Alt-Down", () => press("Shift-Alt-ArrowDown"), "1. a¦\n   - x\n2. b", "1. a\n   - x\n2. a\n   - x\n3. b"],
  ["Tab in a list", () => press("Tab"), "1. a\n2. b¦\n   - x\n3. c", "1. a\n   1. b\n      - x\n2. c"],
  ["Tab in a table", () => press("Tab"), "| a | b |\n| - | - |\n| 1 | 2¦ |", "| a | b |\n| - | - |\n| 1 | 2 |\n|  |  |"],
  ["a column taken out", () => run("table-delete-column"), "| a¦ | b |\n| - | - |\n| 1 | 2 |\n| 3 | 4 |", "| b |\n| - |\n| 2 |\n| 4 |"],
  ["bold in code", () => run("bold"), "```\nwo¦rd\n```", "```\nword\n```"],
  ["a heading in code", () => run("heading-2"), "```\nwo¦rd\n```", "```\nword\n```"],
]

describe("text far down that has not been read yet", () => {
  it.each(cases)("%s does what it does anywhere", (_, act, before, after) => {
    open(before)
    act()
    expect(written()).toBe(after)
  })

  it("Enter numbers the whole of a long list again", () => {
    open(`1. first¦\n${long(2, 2000)}`)
    press("Enter")
    expect(written()).toBe(`1. first\n2. \n${long(3, 2001)}`)
  })

  it.each(cases)("%s writes nothing when it cannot be read in time", (_, act, before) => {
    open(before)
    tooBusy()
    act()
    expect(written()).toBe(before.replace("¦", ""))
  })

  it("Enter is still a line break when it cannot be read in time", () => {
    open("1. a¦\n2. b")
    tooBusy()
    press("Enter")
    expect(written()).toBe("1. a\n\n2. b")
  })
})
