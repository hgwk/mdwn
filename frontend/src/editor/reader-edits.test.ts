// @vitest-environment jsdom
import { history, undo } from "@codemirror/commands"
import { Compartment, EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { beforeAll, describe, expect, it } from "vitest"

import { loadOutsideMarking, takeTextFromOutside } from "@/editor/outside-text"
import { readerEdits } from "@/editor/reader-edits"

function open(doc: string) {
  const [lineSeparator, undoHistory] = [new Compartment(), new Compartment()]
  const view = new EditorView({
    state: EditorState.create({ doc, extensions: [lineSeparator.of(EditorState.lineSeparator.of("\n")), undoHistory.of(history({ newGroupDelay: 0 })), readerEdits] }),
  })
  return { view, now: () => view.state.doc.toString(), disk: (text: string) => takeTextFromOutside(view, text, { lineSeparator, undoHistory }) }
}

// READER_EDITS=5000 tries that many instead of a few.
const SEEDS = Number(process.env.READER_EDITS ?? 300)
const FIRST = Number(process.env.READER_EDITS_FROM ?? 1)
const seeded = (seed: number) => {
  let state = seed
  return (below: number) => (state = (state * 48271) % 2147483647) % below
}
// Lines that repeat, so a comparison can tell the same change in several ways.
const words = ["", "a", "b", "", "aa"]
const pieces = ["", "a", "\n", "b\n\n", "a\n"]

function editAnywhere(view: EditorView, random: (below: number) => number) {
  const from = random(view.state.doc.length + 1)
  const to = Math.min(view.state.doc.length, from + random(6))
  view.dispatch({ changes: { from, to, insert: pieces[random(pieces.length)] }, userEvent: "input" })
}

// Hundreds of random edits each: two seconds alone, more than the usual five on a busy computer.
describe("undo after text from outside, whatever was edited", { timeout: 30_000 }, () => {
  beforeAll(loadOutsideMarking)

  it("never brings back twice what the reader took out and the disk put back", () => {
    for (let seed = FIRST; seed < FIRST + SEEDS; seed += 1) {
      const random = seeded(seed)
      const before = Array.from({ length: 12 }, () => words[random(5)]).join("\n")
      const { view, now, disk } = open(before)
      for (let edit = random(3); edit >= 0; edit -= 1) editAnywhere(view, random)
      const mine = now()
      disk(before)
      while (mine !== before && undo(view)) { /* as far as it goes */ }
      expect(now(), `seed ${seed}: ${JSON.stringify([before, mine])}`).toBe(before)
      view.destroy()
    }
  })

  it("does not join a line put in beside a line break of the reader's to the next one", () => {
    const { view, now, disk } = open("\n\ntwo\n")
    view.dispatch({ changes: { from: 2, insert: "\n" }, userEvent: "input" })
    // Saved, and then written to by an agent.
    disk("\n\n\nNEW\ntwo\n")
    while (undo(view)) { /* as far as it goes */ }
    expect(now()).toContain("\nNEW\ntwo\n")
  })

  it("comes to the agent's edit alone, when the two were apart", () => {
    let kept = 0
    for (let seed = FIRST; seed < FIRST + SEEDS; seed += 1) {
      const random = seeded(seed)
      const mine = Array.from({ length: 6 }, () => words[random(5)]).join("\n")
      const theirs = Array.from({ length: 6 }, () => words[random(5)]).join("\n")
      const { view, now, disk } = open(`${mine}\n---\n${theirs}`)
      for (let edit = random(3); edit >= 0; edit -= 1) {
        const at = random(mine.length + 1)
        view.dispatch({ changes: { from: at, insert: "mine" }, userEvent: "input" })
      }
      const next = `${theirs}\nagent`
      disk(`${now().split("\n---\n")[0]}\n---\n${next}`)
      while (undo(view)) kept += 1
      expect(now(), `seed ${seed}`).toBe(`${mine}\n---\n${next}`)
      view.destroy()
    }
    expect(kept).toBeGreaterThan(SEEDS)
  })
})
