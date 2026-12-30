import { markdown } from "@codemirror/lang-markdown"
import { ensureSyntaxTree } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { GFM } from "@lezer/markdown"
import { describe, expect, it } from "vitest"

import { listTextStarts } from "@/editor/list-hanging-indent"

function startsIn(doc: string) {
  const state = EditorState.create({ doc, extensions: markdown({ extensions: [GFM] }) })
  ensureSyntaxTree(state, doc.length, 5_000)
  return listTextStarts(state, [{ from: 0, to: doc.length }])
    .map(({ line, text }) => doc.slice(text, doc.indexOf("\n", text)).slice(0, 4) + "@" + (text - line))
}

describe("where a list item's text begins", () => {
  it("is not looked for inside a quote, whose own padding it would fight", () => {
    expect(startsIn("> - quoted\n\n- plain\n")).toEqual(["plai@2"])
  })

  it("is not looked for in the opening field block", () => {
    expect(startsIn("---\ntags:\n  - one\n---\n\n- plain\n")).toEqual(["plai@2"])
  })

  it("is after the mark, a task's box, and the space that follows", () => {
    expect(startsIn("- one\n  - two\n- [ ] three\n1.  four\n\nplain\n")).toEqual([
      "one@2", "two@4", "thre@6", "four@4",
    ])
  })
})
