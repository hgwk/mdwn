import { history, redo, undo } from "@codemirror/commands"
import { EditorState } from "@codemirror/state"
import { beforeEach, describe, expect, it } from "vitest"

import { documentText } from "@/editor/file-line-breaks"
import { keepDocumentState, keepMergedState, stateForDocument } from "@/editor/kept-state"
import { loadOutsideMarking } from "@/editor/outside-text"
import { forgetHistories } from "@/lib/editor-history"
import { editorPositionOf, forgetEditorPositions, rememberEditorPosition } from "@/lib/editor-position"
import { lineSeparatorOf } from "@/lib/line-breaks"
import { mergeChanges, type MergedChanges } from "@/lib/merge-changes"

const extensionsFor = (text: string) => [history(), EditorState.lineSeparator.of(lineSeparatorOf(text))]
const after = (state: EditorState, command: typeof undo) => {
  let next = state
  command({ state, dispatch: (transaction) => { next = transaction.state } })
  return next
}

beforeEach(() => { forgetHistories(); forgetEditorPositions() })

describe("a document both changes were put into", () => {
  for (const ending of ["\n", "\r\n", "\r"]) {
    const written = (text: string) => text.replaceAll("\n", ending)
    const base = written("one\n\ntwo\n\nthree"), disk = written("zero\n\none\n\ntwo\n\nthree\n")

    it(`is undone in one step, and the reader's own edit in the next (${JSON.stringify(ending)})`, () => {
      const opened = EditorState.create({ doc: base, extensions: extensionsFor(base) })
      const at = opened.doc.line(3).from
      const edited = opened.update({ changes: { from: at, insert: "MINE " }, selection: { anchor: at + 5 }, userEvent: "input.type" }).state
      const mine = documentText(edited)
      const merged = mergeChanges(base, mine, disk) as MergedChanges
      expect(merged.text).toBe(written("zero\n\none\n\nMINE two\n\nthree\n"))
      keepDocumentState(1, edited)
      rememberEditorPosition(1, { anchor: at + 5, head: at + 5, topOffset: at, scroll: {}, documentLength: edited.doc.length })

      keepMergedState(1, mine, merged)
      // The caret is still after the word it was after.
      const place = editorPositionOf(1)!
      const { restored, state } = stateForDocument(1, merged.text, extensionsFor(merged.text))
      expect(restored).toBe(true)
      expect(documentText(state)).toBe(merged.text)
      expect(state.sliceDoc(place.head - 5, place.head)).toBe("MINE ")
      expect(place.scroll).toBeNull()

      const undone = after(state, undo)
      expect(documentText(undone)).toBe(mine)
      expect(documentText(after(undone, redo))).toBe(merged.text)
      expect(documentText(after(undone, undo))).toBe(base)
    })
  }

  it("can be undone when nothing of the document's editor was kept", () => {
    keepMergedState(1, "MINE\n\nb\n", mergeChanges("a\n\nb\n", "MINE\n\nb\n", "a\n\nTHEIRS\n") as MergedChanges)
    const text = "MINE\n\nTHEIRS\n"
    const { restored, state } = stateForDocument(1, text, extensionsFor(text))
    expect(restored).toBe(true)
    expect(documentText(after(state, undo))).toBe("MINE\n\nb\n")
  })
})

it("keeps the marks on what else changed outside, through the merge and back in front", async () => {
  await loadOutsideMarking()
  const { outsideChanges, takeOutsideText } = await import("@/editor/outside-changes")
  const opened = EditorState.create({ doc: "one\n\ntwo\n\nthree\n", extensions: extensionsFor("\n") })
  const told = opened.update(takeOutsideText(opened, opened.toText("one\n\ntwo\n\nthree, outside\n"))).state
  const edited = told.update({ changes: { from: 0, insert: "MINE " } }).state
  keepDocumentState(1, edited)
  const mine = documentText(edited)
  keepMergedState(1, mine, mergeChanges(documentText(told), mine, "one\n\nTWO\n\nthree, outside\n") as MergedChanges)
  const { state } = stateForDocument(1, "MINE one\n\nTWO\n\nthree, outside\n", extensionsFor("\n"))
  const marked = (from: EditorState) => outsideChanges(from).map(({ from: start, to }) => from.sliceDoc(start, to))
  expect(marked(state)).toEqual(["three, outside"])
  expect(marked(after(state, undo))).toEqual(["three, outside"])
})
