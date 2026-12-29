// @vitest-environment jsdom
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { DOCUMENT_PANEL_ID } from "@/components/tab-bar"
import { selectedLines, selectedWords } from "@/lib/front-editor"

afterEach(() => { document.body.innerHTML = "" })

const select = (anchor: number, head: number) => {
  document.body.innerHTML = `<section id="${DOCUMENT_PANEL_ID}"></section>`
  new EditorView({ doc: "one two\nthree", selection: { anchor, head }, parent: document.getElementById(DOCUMENT_PANEL_ID)! })
}

describe("the words selected in the document in front", () => {
  it.each([
    ["inside a line", 4, 7, "two"],
    ["made backwards", 7, 4, "two"],
    ["with the space around them", 3, 7, "two"],
    ["empty", 3, 3, ""],
    ["across lines", 4, 10, ""],
    ["with the line's own end", 4, 8, ""],
  ])("%s", (_, anchor, head, words) => {
    select(anchor, head)
    expect(selectedWords()).toBe(words)
  })

  it("are none without a document", () => expect(selectedWords()).toBe(""))
})

describe("the lines the selection touches", () => {
  it.each([
    ["inside a line", 0, 3, { first: 1, last: 1 }],
    ["across lines, made backwards", 10, 4, { first: 1, last: 2 }],
    // Triple-clicking a line selects its end too, up to the start of the next.
    ["a whole line with its end", 0, 8, { first: 1, last: 1 }],
    ["only a line's end", 7, 8, { first: 1, last: 1 }],
    ["empty", 3, 3, null],
  ])("%s", (_, anchor, head, lines) => {
    select(anchor, head)
    expect(selectedLines()).toEqual(lines)
  })

  it("are none in a comparison, whose text may not be the document's", () => {
    select(0, 3)
    const panel = document.getElementById(DOCUMENT_PANEL_ID)!
    const merge = document.createElement("div")
    merge.className = "mdwn-comparison"
    merge.append(...panel.childNodes)
    panel.append(merge)
    expect(selectedLines()).toBeNull()
  })

  it("are none without a document", () => expect(selectedLines()).toBeNull())
})
