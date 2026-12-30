// @vitest-environment jsdom
import { history, undo } from "@codemirror/commands"
import { Text } from "@codemirror/state"
import { EditorView, runScopeHandlers } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { outsideChanges, takeOutsideText } from "@/editor/outside-changes"
import { goToOutsideChange, keepChange, marking, putBackChange } from "@/editor/outside-marking"

let view: EditorView
const text = () => view.state.doc.toString()
const card = () => view.dom.querySelector<HTMLElement>(".cm-outside-review")
const press = (label: string) => [...card()!.querySelectorAll("button")].find((each) => each.textContent === label)!.click()

function changed(before: string, after: string) {
  view = new EditorView({ parent: document.body, doc: before, extensions: history() })
  view.dispatch(takeOutsideText(view.state, Text.of(after.split("\n")), marking))
}

afterEach(() => view.destroy())

describe("looking at one change from outside", () => {
  it("shows what was there, and puts that one back", () => {
    changed("a\nthe old words\nb\nc", "a\nthe new words\nb\nC")
    goToOutsideChange(view, 1)
    expect(card()!.querySelector("pre")!.textContent).toBe("the old words")
    expect(card()!.querySelector("del")!.textContent).toBe("old")
    press("Put back")
    expect(text()).toBe("a\nthe old words\nb\nC")
    expect(card()).toBeNull()
    expect(outsideChanges(view.state)).toHaveLength(1)
    undo(view)
    expect(text()).toBe("a\nthe new words\nb\nC")
  })

  it("keeps one, and leaves the others marked", () => {
    changed("0\na\nb\nc", "0\nA\nb\nC")
    goToOutsideChange(view, 1)
    press("Keep change")
    expect(text()).toBe("0\nA\nb\nC")
    expect(outsideChanges(view.state).map(({ from }) => from)).toEqual([6])
  })

  it.each([
    ["changed lines", "a\nb\nc", "a\nx\ny\nc"], ["added lines", "a\nc", "a\nb\nb\nc"], ["lines added at the top", "c", "a\nb\nc"],
    ["lines added at the end", "a", "a\nb\n"], ["removed lines", "a\nb\nc", "a\nc"], ["lines removed from the top", "a\nb\nc", "c"],
    ["lines removed from the end", "a\nb\nc", "a"], ["everything removed", "a\nb", ""], ["everything new", "", "a\nb"],
    ["several at once", "one\n\ntwo\n\nthree\n\nfour\n", "zero\none\n\n\n\nTHREE\n\nfour\nfive\n"],
  ])("puts back %s exactly, one after another", (_what, before, after) => {
    changed(before, after)
    for (let left = 20; left && outsideChanges(view.state).length; left -= 1) {
      goToOutsideChange(view, 1)
      expect(putBackChange(view)).toBe(true)
    }
    expect(text()).toBe(before)
  })

  it("puts back in any order", () => {
    changed("one\ntwo\nthree\nfour\nfive", "one\nTWO\nthree\nfive\nsix")
    for (const direction of [-1, -1, 1] as const) {
      goToOutsideChange(view, direction)
      putBackChange(view)
    }
    expect(text()).toBe("one\ntwo\nthree\nfour\nfive")
  })

  it("closes at Escape, and does nothing where nothing changed", () => {
    changed("a\nb\nc", "a\nb\nC")
    goToOutsideChange(view, 1)
    runScopeHandlers(view, new KeyboardEvent("keydown", { key: "Escape" }), "editor")
    expect(card()).toBeNull()
    view.dispatch({ selection: { anchor: 0 } })
    expect(putBackChange(view)).toBe(false)
    expect(keepChange(view)).toBe(false)
    expect(text()).toBe("a\nb\nC")
  })

  it("goes when the change under it does", () => {
    changed("a\nb", "a\nB")
    goToOutsideChange(view, 1)
    view.dispatch(takeOutsideText(view.state, Text.of(["a", "b"])))
    expect(card()).toBeNull()
  })
})
