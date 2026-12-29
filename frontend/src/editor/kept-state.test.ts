// @vitest-environment jsdom
import { ensureSyntaxTree, foldEffect, foldedRanges, syntaxTree } from "@codemirror/language"
import { openSearchPanel, searchPanelOpen } from "@codemirror/search"
import { history, undo } from "@codemirror/commands"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { beforeEach, expect, it } from "vitest"

import { keepDocumentState, keepMergedState, stateForDocument } from "@/editor/kept-state"
import { markdownWriting } from "@/editor/markdown-writing"
import { loadOutsideMarking, outsideMarking } from "@/editor/outside-text"
import { forgetHistories } from "@/lib/editor-history"

beforeEach(forgetHistories)

const extensions = () => [markdownWriting(), history()]
const long = "# Heading\n\nwords **bold** and more\n\n".repeat(4000)

it("comes back with what was read of the document, which a long one takes a while to read again", () => {
  const opened = EditorState.create({ doc: long, extensions: extensions() })
  ensureSyntaxTree(opened, long.length, 10_000)
  keepDocumentState(1, opened.update({}).state)
  const { restored, state } = stateForDocument(1, long, extensions())
  expect(restored).toBe(true)
  expect(syntaxTree(state).length).toBe(long.length)
})

it("keeps the undo history and the folds, and nothing of what was open around them", () => {
  const view = new EditorView({ state: EditorState.create({ doc: "# a\n\nb\n", extensions: extensions() }) })
  view.dispatch({ changes: { from: 0, insert: "x" }, effects: foldEffect.of({ from: 3, to: 6 }) })
  openSearchPanel(view)
  expect(searchPanelOpen(view.state)).toBe(true)
  const text = view.state.doc.toString()
  keepDocumentState(1, view.state)
  view.destroy()

  const { state } = stateForDocument(1, text, extensions())
  expect(searchPanelOpen(state)).toBe(false)
  expect(foldedRanges(state).size).toBe(1)
  let undone = state
  undo({ state, dispatch: (transaction) => { undone = transaction.state } })
  expect(undone.doc.toString()).toBe("# a\n\nb\n")
})

it("keeps the marks of outside changes on their lines, through a merge above them too", async () => {
  await loadOutsideMarking()
  const marking = outsideMarking()!
  const opened = EditorState.create({ doc: "one\ntwo\nthree\n", extensions: extensions() })
  const changed = opened.update(marking.takeOutsideText(opened, opened.toText("one\ntwo\nTHREE\n"))).state
  const marked = (state: EditorState) => marking.outsideChanges(state).map(({ from, to }) => state.sliceDoc(from, to))
  expect(marked(changed)).toEqual(["THREE"])

  keepDocumentState(1, changed)
  keepMergedState(1, "one\ntwo\nTHREE\n", { text: "zero\none\ntwo\nTHREE\n", changes: [{ from: 0, to: 0, insert: "zero\n" }] })
  const { restored, state } = stateForDocument(1, "zero\none\ntwo\nTHREE\n", extensions())
  expect(restored).toBe(true)
  expect(state.doc.toString()).toBe("zero\none\ntwo\nTHREE\n")
  expect(marked(state)).toEqual(["THREE"])
})
