// @vitest-environment jsdom
import { markdown } from "@codemirror/lang-markdown"
import { forceParsing } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, expect, it, vi } from "vitest"

import { livePreview } from "@/editor/live-preview"

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren() })

/** What is drawn with nothing on screen, as the editor has it before it is
    measured and for a moment after a long jump. */
function drawnWith(viewportAt: number) {
  const doc = "Some **bold** words here.\n\n".repeat(8000)
  const view = new EditorView({ parent: document.body, state: EditorState.create({ doc, extensions: [markdown(), livePreview()] }) })
  forceParsing(view, doc.length, 5000)
  vi.spyOn(view, "visibleRanges", "get").mockReturnValue([])
  vi.spyOn(view, "viewport", "get").mockReturnValue({ from: viewportAt, to: viewportAt })
  view.dispatch({ selection: { anchor: 1 } })
  const at: number[] = []
  for (const source of view.state.facet(EditorView.decorations)) {
    const set = typeof source === "function" ? source(view) : source
    set.between(0, doc.length, (from) => { at.push(from) })
  }
  view.destroy()
  return at
}

it.each([0, 100_000])("draws about a screen, not the whole of a long document, while nothing is on screen (%i)", (place) => {
  const at = drawnWith(place)

  expect(at.length).toBeGreaterThan(50)
  expect(at.every((from) => Math.abs(from - place) < 25_000)).toBe(true)
})
