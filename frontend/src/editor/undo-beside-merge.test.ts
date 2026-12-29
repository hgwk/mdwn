// @vitest-environment jsdom
import { history, undo, undoDepth } from "@codemirror/commands"
import { Compartment, EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { beforeAll, expect, it } from "vitest"

import { documentText } from "@/editor/file-line-breaks"
import { loadOutsideMarking, takeTextFromOutside, withMergeKnown } from "@/editor/outside-text"
import { readerEdits } from "@/editor/reader-edits"
import { lineSeparatorOf } from "@/lib/line-breaks"
import { mergeChanges, type MergedChanges } from "@/lib/merge-changes"

beforeAll(loadOutsideMarking)

/** An editor where the reader has put something in at a place, and another
    program's text is then taken in beside it. */
function takenBeside(base: string, { at, insert }: { at: number; insert: string }, theirs: string) {
  const undoHistory = new Compartment(), lineSeparator = new Compartment()
  const view = new EditorView({ state: EditorState.create({
    doc: base,
    extensions: [undoHistory.of(history()), lineSeparator.of(EditorState.lineSeparator.of(lineSeparatorOf(base))), readerEdits],
  }) })
  view.dispatch({ changes: { from: at, insert: view.state.toText(insert) }, userEvent: "input.type" })
  const mine = documentText(view.state)
  const merged = mergeChanges(base, mine, theirs) as MergedChanges
  withMergeKnown({ mine, base, theirs, text: merged.text }, () => takeTextFromOutside(view, merged.text, { undoHistory, lineSeparator }))
  expect(documentText(view.state)).toBe(merged.text)
  return view
}

it("keeps undo to the reader's own edit when another program wrote elsewhere", () => {
  const base = "one\n\ntwo\n\nthree\n"
  const view = takenBeside(base, { at: 3, insert: ", mine" }, base.replace("three", "theirs"))
  expect(undoDepth(view.state)).toBe(1)
  undo(view)
  expect(documentText(view.state)).toBe("one\n\ntwo\n\ntheirs\n")
})

it("keeps it among blank lines alike, as long as undo comes out right", () => {
  const theirs = "\n\n---\n\n"
  const view = takenBeside("\n\n\n\n", { at: 0, insert: "mine" }, theirs)
  expect(undoDepth(view.state)).toBe(1)
  undo(view)
  expect(documentText(view.state)).toBe(theirs)
})

it("keeps it beside a line that a comparison could take for the reader's", () => {
  const view = takenBeside("\n\n\n", { at: 0, insert: "\n" }, "one\n\n\n\n")
  undo(view)
  expect(documentText(view.state)).toBe("one\n\n\n\n")
})

it("drops it where undo would take out another blank line than the reader's", () => {
  const view = takenBeside("\n\n\nx\n", { at: 0, insert: "\n" }, "\n\nx\n\nx\n")
  expect(undoDepth(view.state)).toBe(0)
})

it("keeps a file of mixed line breaks to its bytes", () => {
  const base = "a\r\nb\n\r\nc\r\n", theirs = "a\r\nb\n\r\nc\r\nd\n\n\r\n"
  const view = takenBeside(base, { at: 1, insert: " mine" }, theirs)
  undo(view)
  expect(documentText(view.state)).toBe(theirs)
})

it("never joins two lines by taking back a line break the reader put in", () => {
  const base = "\nsame\n\n\n\nline 5\n\n---\n"
  const theirs = "\nsame\n---\n\n\n\nline 5\n\n---\n"
  const view = takenBeside(base, { at: 8, insert: "\n" }, theirs)
  while (undo(view));
  expect(documentText(view.state)).not.toContain("same---")
})
