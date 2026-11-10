import { EditorSelection, EditorState } from "@codemirror/state"
import { describe, expect, it } from "vitest"

import { toggleTask } from "@/editor/task-list"

/** The document after the command, with | where the caret ends up. */
function run(doc: string, from: number, to = from): string {
  let state = EditorState.create({ doc, selection: EditorSelection.range(from, to) })
  toggleTask({ state, dispatch: (tr) => { state = tr.state } })
  const text = state.doc.toString()
  const head = state.selection.main.head
  return `${text.slice(0, head)}|${text.slice(head)}`
}

describe("toggling a task", () => {
  it("makes a plain line a task, keeping the caret on its text", () => {
    expect(run("buy milk", 3)).toBe("- [ ] buy| milk")
  })

  it("starts a task on an empty line with the caret after the box", () => {
    expect(run("", 0)).toBe("- [ ] |")
  })

  it("adds a box to a list item, keeping its marker", () => {
    expect(run("* buy milk", 10)).toBe("* [ ] buy milk|")
    expect(run("2. buy milk", 11)).toBe("2. [ ] buy milk|")
  })

  it("checks an open task and opens a checked one", () => {
    expect(run("- [ ] buy milk", 14)).toBe("- [x] buy milk|")
    expect(run("- [x] buy milk", 14)).toBe("- [ ] buy milk|")
    expect(run("- [X] buy milk", 14)).toBe("- [ ] buy milk|")
  })

  it("keeps a nested item's indentation", () => {
    expect(run("  - [ ] nested", 14)).toBe("  - [x] nested|")
    expect(run("    plain", 9)).toBe("    - [ ] plain|")
  })

  it("toggles every line a selection covers and passes over blank ones", () => {
    let state = EditorState.create({ doc: "one\n\n- [ ] two", selection: EditorSelection.range(0, 14) })
    toggleTask({ state, dispatch: (tr) => { state = tr.state } })
    expect(state.doc.toString()).toBe("- [ ] one\n\n- [x] two")
  })

  it("does nothing to a read-only document", () => {
    const state = EditorState.create({ doc: "one", extensions: EditorState.readOnly.of(true) })
    expect(toggleTask({ state, dispatch: () => { throw new Error("dispatched") } })).toBe(false)
  })

  it("leaves the next line alone when the selection ends at its start", () => {
    let state = EditorState.create({ doc: "one\ntwo", selection: EditorSelection.range(0, 4) })
    toggleTask({ state, dispatch: (tr) => { state = tr.state } })
    expect(state.doc.toString()).toBe("- [ ] one\ntwo")
  })

  it("works inside a blockquote", () => {
    expect(run("> - [ ] quoted", 14)).toBe("> - [x] quoted|")
    expect(run("> plain", 7)).toBe("> - [ ] plain|")
  })
})
