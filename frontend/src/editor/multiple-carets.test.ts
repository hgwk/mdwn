import { selectNextOccurrence } from "@codemirror/search"
import { EditorSelection, EditorState } from "@codemirror/state"
import { describe, expect, it } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"

describe("more than one caret", () => {
  it("keeps every caret the reader placed", () => {
    const state = EditorState.create({
      doc: "one two one",
      extensions: markdownWriting(),
      selection: EditorSelection.create([EditorSelection.cursor(0), EditorSelection.cursor(8)]),
    })

    expect(state.selection.ranges).toHaveLength(2)
  })

  it("adds the next match beside the current one on Mod-D", () => {
    let state = EditorState.create({
      doc: "one two one",
      extensions: markdownWriting(),
      selection: EditorSelection.range(0, 3),
    })

    selectNextOccurrence({ state, dispatch: (tr) => { state = tr.state } })

    expect(state.selection.ranges.map((r) => [r.from, r.to])).toEqual([[0, 3], [8, 11]])
  })
})
