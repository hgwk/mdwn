import { EditorState, Text } from "@codemirror/state"
import { describe, expect, it } from "vitest"

import { outsideChanges, takeOutsideText, textBeforeOutsideChanges } from "@/editor/outside-changes"

const start = (doc: string, anchor = 0) => EditorState.create({ doc, selection: { anchor } })
const outside = (state: EditorState, text: string) => state.update(takeOutsideText(state, Text.of(text.split("\n")))).state
const typed = (state: EditorState, from: number, insert: string, to = from) => state.update({ changes: { from, to, insert } }).state

/** Each mark, as its kind and the lines it is on. */
const marks = (state: EditorState) => outsideChanges(state).map((mark) => {
  const [first, last] = [state.doc.lineAt(mark.from).number, state.doc.lineAt(mark.to).number]
  return `${mark.kind} ${mark.kind === "deleted" ? mark.above ? "above 1" : `after ${first}` : `${first}-${last}`}`
})

describe("what changed outside", () => {
  it("tells lines added, changed and removed apart", () => {
    const state = outside(start("a\nb\nc\nd\ne"), "a\nnew\nb\nC\nd")
    expect(marks(state)).toEqual(["added 2-2", "modified 4-4", "deleted after 5"])
    expect(state.doc.toString()).toBe("a\nnew\nb\nC\nd")
  })

  it("marks lines removed from the very top", () => {
    expect(marks(outside(start("a\nb\nc"), "b\nc"))).toEqual(["deleted above 1"])
  })

  it("leaves the caret beside the text it was in", () => {
    const state = outside(start("one\n\ntwo words\n\nthree", 9), "zero\n\none\n\ntwo words more\n\nthree")
    const { head } = state.selection.main
    expect(state.sliceDoc(head - 4, head + 5)).toBe("two words")
  })

  it("gathers one change after another, each where it is now", () => {
    let state = outside(start("a\nb\nc\nd"), "a\nb\nc\nD")
    state = outside(state, "first\na\nb\nc\nD")
    state = outside(state, "first\na\nc\nD")
    expect(marks(state)).toEqual(["added 1-1", "deleted after 2", "modified 4-4"])
  })

  it("marks nothing once the text is back as it was", () => {
    expect(marks(outside(outside(start("a\nb"), "a\nB"), "a\nb"))).toEqual([])
  })

  it("never marks what the reader typed", () => {
    let state = typed(start("a\nb\nc"), 1, " mine")
    expect(marks(state)).toEqual([])
    state = outside(state, "a mine\nb\nC")
    expect(marks(state)).toEqual(["modified 3-3"])
  })

  it("keeps each mark on its line as the reader types elsewhere", () => {
    let state = outside(start("a\nb\nc\nd"), "a\nB\nd")
    state = typed(state, 0, "top\n\n")
    expect(marks(state)).toEqual(["modified 4-4"])
    state = outside(start("a\nb\nc"), "a\nc")
    state = typed(state, 0, "top\n")
    expect(marks(state)).toEqual(["deleted after 2"])
  })

  it("takes a mark away when the reader edits its line", () => {
    expect(marks(typed(outside(start("a\nb\nc"), "a\nB\nc"), 3, "!"))).toEqual([])
  })

  it("takes only the edited line out of a run of added ones", () => {
    const state = outside(start("a\nz"), "a\n1\n2\n3\nz")
    expect(marks(typed(state, 4, "!", 5))).toEqual(["added 2-2", "added 4-4"])
  })

  it("does not bring back a mark the reader has dealt with", () => {
    let state = typed(outside(start("a\nb\nc"), "a\nB\nc"), 3, "!")
    state = outside(state, "a\nB!\nC")
    expect(marks(state)).toEqual(["modified 3-3"])
  })

  it("gives back the text before, with what the reader typed since", () => {
    let state = outside(start("top\na\nb\nc\nd"), "a\nB\nnew\nd\nend")
    expect(textBeforeOutsideChanges(state)).toBe("top\na\nb\nc\nd")
    state = typed(state, 1, " mine")
    expect(textBeforeOutsideChanges(state)).toBe("top\na mine\nb\nc\nd")
  })

  it("gives the text before with the file's own line breaks", () => {
    const state = EditorState.create({ doc: "a\r\nb", extensions: EditorState.lineSeparator.of("\r\n") })
    expect(textBeforeOutsideChanges(outside(state, "a\nB"))).toBe("a\r\nb")
  })

  it("gives the text before back exactly, whatever changed and was typed", () => {
    let seed = 11
    const random = (below: number) => (seed = seed * 16807 % 2147483647) % below
    for (let round = 0; round < 200; round += 1) {
      const first = Array.from({ length: 1 + random(20) }, () => `${random(6)}`)
      let state = start(first.join("\n"))
      for (let step = 0; step < 3; step += 1) {
        const next = state.doc.toString().split("\n").flatMap((line) => random(6) === 0 ? [] : random(6) === 0 ? [line, "x"] : [line])
        state = outside(state, next.join("\n"))
        expect(state.doc.toString()).toBe(next.join("\n"))
        expect(textBeforeOutsideChanges(state)).toBe(first.join("\n"))
      }
    }
  })
})
