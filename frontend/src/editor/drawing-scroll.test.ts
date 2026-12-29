// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { forceParsing } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, expect, it, vi } from "vitest"

import { drawingScroll } from "@/editor/drawings"
import { livePreview } from "@/editor/live-preview"

let view: EditorView | null = null
afterEach(() => {
  view?.destroy()
  view = null
})

const drawing = "```\n┌──┐\n│한│\n└──┘\n```"

function show(doc: string) {
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc, selection: { anchor: doc.length }, extensions: [markdown(), livePreview(), drawingScroll] }),
  })
  forceParsing(view, doc.length, 5000)
  return [...view.contentDOM.querySelectorAll<HTMLElement>(".cm-md-drawing")]
}

it("is as wide on every line as on its widest, counted in columns", () => {
  const lines = show(`${drawing}\n\nend`)

  expect(lines.map((line) => line.style.getPropertyValue("--columns"))).toEqual(["4", "4", "4", "4", "4"])
  expect(lines.map((line) => line.classList.contains("cm-md-drawing-end"))).toEqual([false, false, false, false, true])
})

it("scrolls all the lines of one drawing together, and no other's", async () => {
  const lines = show(`${drawing}\n\n${drawing}\n\nend`)

  lines[1].scrollLeft = 30
  await vi.waitFor(() => {
    lines[1].dispatchEvent(new Event("scroll"))
    expect(lines.map((line) => line.scrollLeft)).toEqual([30, 30, 30, 30, 30, 0, 0, 0, 0, 0])
  })
})

it("keeps what is drawn as selected to the drawing, while all of it is in one", async () => {
  const lines = show(`${drawing}\n\nend`)
  const kept = () => view!.scrollDOM.classList.contains("cm-in-drawing")
  await vi.waitFor(() => {
    lines[1].scrollLeft += 1
    lines[1].dispatchEvent(new Event("scroll"))
    expect(lines[2].scrollLeft).toBeGreaterThan(0)
  })

  view!.dispatch({ selection: { anchor: 5, head: 12 } })
  expect(kept()).toBe(true)
  view!.dispatch({ selection: { anchor: 5, head: view!.state.doc.length } })
  expect(kept()).toBe(false)
  view!.dispatch({ selection: { anchor: 5 } })
  expect(kept()).toBe(false)
})
