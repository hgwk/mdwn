// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { Text } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { outsideChanges, takeOutsideText } from "@/editor/outside-changes"
import { clearOutsideChanges, goToOutsideChange, marking } from "@/editor/outside-marking"
import { outsideChangeCount } from "@/lib/outside-change-count"

let view: EditorView
const line = () => view.state.doc.lineAt(view.state.selection.main.head).number

function changed(before: string, after: string) {
  view = new EditorView({ parent: document.body, doc: before, extensions: markdown() })
  view.dispatch(takeOutsideText(view.state, Text.of(after.split("\n")), marking))
}

describe("going through what changed outside", () => {
  afterEach(() => view.destroy())

  it("goes to each in turn and round again, either way", () => {
    changed("a\nb\nc\nd\ne\nf", "a\nB\nc\nnew\nd\nf")
    const visited: number[] = []
    for (let step = 0; step < 4; step += 1) {
      goToOutsideChange(view, 1)
      visited.push(line())
    }
    expect(visited).toEqual([2, 4, 5, 2])
    goToOutsideChange(view, -1)
    expect(line()).toBe(5)
    goToOutsideChange(view, -1)
    expect(line()).toBe(4)
  })

  /** Colour and place say nothing to a screen reader. */
  it("says which change it came to", () => {
    changed("a\nb\nc", "a\nx\ny\nb\nC")
    goToOutsideChange(view, 1)
    expect(view.dom.querySelector(".cm-announced")?.textContent).toBe("Change 1 of 2: 2 lines added.")
    goToOutsideChange(view, 1)
    expect(view.dom.querySelector(".cm-announced")?.textContent).toContain("Change 2 of 2: 1 line changed.")
  })

  it("does nothing when nothing changed", () => {
    view = new EditorView({ parent: document.body, doc: "a\nb" })
    goToOutsideChange(view, 1)
    expect(line()).toBe(1)
  })

  it("takes every mark away and leaves the text", () => {
    changed("a\nb", "a\nB")
    expect(outsideChangeCount()).toBe(1)
    clearOutsideChanges(view)
    expect(outsideChanges(view.state)).toEqual([])
    expect(outsideChangeCount()).toBe(0)
    expect(view.state.doc.toString()).toBe("a\nB")
    // What was pressed goes with the marks; the focus must not go with it.
    expect(view.hasFocus).toBe(true)
  })

  it("counts none once the editor has gone", () => {
    changed("a\nb", "a\nB")
    view.destroy()
    expect(outsideChangeCount()).toBe(0)
  })
})
